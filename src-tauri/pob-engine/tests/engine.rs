//! Runs the real Path of Building from src-tauri/pob (PoE1) and src-tauri/pob2
//! (PoE2), as scripts/fetch-pob.sh downloads them.
//! Expected numbers come from PoB's own headless wrapper in plain LuaJIT, so
//! these tests check that the embedded engine calculates exactly like PoB.
//! Skipped when PoB isn't downloaded, unless REQUIRE_POB is set (CI sets it).

use std::path::PathBuf;

use pob_engine::{Engine, Game, Mode, StatWeight};

fn pob_dir() -> Option<PathBuf> {
    pob_dir_of(Game::Poe1)
}

fn pob_dir_of(game: Game) -> Option<PathBuf> {
    let folder = game.pob_folder();
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join(folder);
    if dir.join("src/HeadlessWrapper.lua").exists() {
        return Some(dir);
    }
    if std::env::var_os("REQUIRE_POB").is_some() {
        panic!("Path of Building not found in src-tauri/{folder}; run scripts/fetch-pob.sh");
    }
    eprintln!("skipping: Path of Building not downloaded (scripts/fetch-pob.sh)");
    None
}

fn assert_close(stats: &std::collections::BTreeMap<String, f64>, key: &str, expected: f64) {
    let actual = *stats.get(key).unwrap_or_else(|| panic!("{key} missing from PoB output"));
    assert!((actual - expected).abs() < 1e-4, "{key}: expected {expected}, got {actual}");
}

#[test]
fn calculates_a_build_like_path_of_building() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let build = engine.load_build(xml).expect("build loads");

    assert_eq!(build.main_skill.as_deref(), Some("Fireball"));
    assert!(build.pob_version.as_deref().is_some_and(|v| v.starts_with('v')), "{:?}", build.pob_version);
    assert_close(&build.stats, "CombinedDPS", 2848.596511);
    assert_close(&build.stats, "TotalDPS", 1608.566667);
    assert_close(&build.stats, "AverageHit", 1206.425);
    assert_close(&build.stats, "Life", 1125.0);
    assert_close(&build.stats, "Mana", 590.0);
    assert_close(&build.stats, "TotalEHP", 745.237304);
    assert_close(&build.stats, "FireResist", -60.0);

    // The engine keeps running: a second build on the same engine works too.
    let again = engine.load_build(xml).expect("build loads again");
    assert_eq!(again.stats.get("CombinedDPS"), build.stats.get("CombinedDPS"));
}

#[test]
fn reports_xml_that_is_not_a_build() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    assert!(engine.load_build("this is not build XML").is_err());
}

const RING: &str = "Item Class: Rings
Rarity: Rare
Test Loop
Gold Ring
--------
Item Level: 80
--------
+50 to maximum Life
+30% to Fire Resistance
";

#[test]
fn tries_an_item_in_every_slot_it_fits() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let trial = engine.try_item(xml, RING, Mode::Configured).expect("item tried");

    assert_eq!(trial.item, "Test Loop, Gold Ring");
    let slots: Vec<_> = trial.slots.iter().map(|s| s.slot.as_str()).collect();
    assert_eq!(slots, ["Ring 1", "Ring 2"]);
    for slot in &trial.slots {
        assert_eq!(slot.replaces, None);
        assert!(slot.stats["Life"] > trial.before["Life"] + 49.0, "life goes up in {}", slot.slot);
        assert_close(&slot.stats, "FireResist", -30.0);
    }
    assert_close(&trial.before, "Life", 1125.0);
    assert_eq!(trial.required_level, Some(20.0), "Gold Ring's base level");
}

#[test]
fn reports_text_that_is_not_an_item() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let err = engine.try_item(xml, "hello", Mode::Configured).unwrap_err();
    assert!(err.contains("couldn't read that item"), "{err}");
}

#[test]
fn analyses_a_build_and_leaves_it_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let before = engine.load_build(xml).expect("build loads");
    let analysis = engine.analyse(xml, Mode::Configured).expect("analysed");

    assert_eq!(analysis["configured"]["CombinedDPS"].as_f64(), before.stats.get("CombinedDPS").copied());
    assert_eq!(analysis["cleared"].as_array().map_or(0, |a| a.len()), 0, "fixture changes no PoB defaults");
    assert!(analysis["uber"]["CombinedDPS"].as_f64().unwrap() < before.stats["CombinedDPS"]);
    assert_eq!(analysis["pantheonMajor"]["options"].as_array().unwrap().len(), 4);
    assert!(analysis["supports"].is_null(), "Fireball alone has no supports to rank");

    let after = engine.load_build(xml).expect("build loads again");
    assert_eq!(after.stats.get("CombinedDPS"), before.stats.get("CombinedDPS"));
}

#[test]
fn finds_passives_to_take_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    // Made-up: the fireball witch with 116 points around the Witch start, three
    // Elementalist points and a Life Mastery.
    let xml = include_str!("fixtures/elementalist-tree.xml");
    let before = engine.load_build(xml).expect("build loads");
    let result = engine.passives(xml, Mode::Configured).expect("passives");

    assert_eq!(result["pointsUsed"].as_f64(), Some(116.0));
    assert_eq!(result["ascendancyUsed"].as_f64(), Some(3.0));
    assert_eq!(result["before"]["CombinedDPS"].as_f64(), before.stats.get("CombinedDPS").copied());
    let candidates = result["candidates"].as_array().expect("candidates");
    for kind in ["small", "notable", "keystone", "mastery", "ascendancy"] {
        assert!(candidates.iter().any(|c| c["kind"] == kind), "no {kind} candidate");
    }
    for c in candidates {
        let points = c["points"].as_u64().unwrap();
        let via = c["via"].as_array().expect("via is a list").len() as u64;
        match c["kind"].as_str().unwrap() {
            "small" | "mastery" => assert_eq!((points, via), (1, 0), "{c}"),
            "notable" | "keystone" => assert!((1..=4).contains(&points) && via == points - 1, "{c}"),
            "ascendancy" => assert!(points <= 5 && via == points - 1, "{c}"),
            other => panic!("unexpected kind {other}"),
        }
    }
    let gains = candidates.iter().filter(|c| c["stats"]["CombinedDPS"].as_f64() > before.stats.get("CombinedDPS").copied());
    assert!(gains.count() > 10, "Fireball gains from nodes near the Witch start");

    let swaps = result["masterySwaps"].as_array().expect("swaps");
    const CURRENT_EFFECT: &str = "10% more Maximum Life if you have at least 6 Life Masteries allocated";
    assert!(!swaps.is_empty());
    assert!(swaps.iter().all(|s| s["lines"][0] != CURRENT_EFFECT), "the current effect is not a swap");
    assert!(swaps.iter().all(|s| s["name"] == "Life Mastery" && s["replaces"] == serde_json::json!([CURRENT_EFFECT])));

    let after = engine.load_build(xml).expect("build loads again");
    assert_eq!(after.stats, before.stats);
}

#[test]
fn passives_on_an_empty_tree_are_its_start_neighbours() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let result = engine.passives(include_str!("fixtures/fireball-witch.xml"), Mode::Configured).expect("passives");
    let candidates = result["candidates"].as_array().expect("candidates");
    assert!(!candidates.is_empty() && candidates.iter().all(|c| c["points"] == 1));
    assert_eq!(result["masterySwaps"], serde_json::json!([]));
}

/// The fireball witch with an active magic Silver Flask, a ring, and the
/// enemy set as shocked (a situational assumption). Made up.
fn witch_with_flask() -> String {
    include_str!("fixtures/fireball-witch.xml")
        .replace(
            "<ItemSet id=\"1\"/>",
            "<Item id=\"1\">Rarity: MAGIC\nSilver Flask\n</Item>\
             <Item id=\"2\">Rarity: RARE\nTest Loop\nGold Ring\n+50 to maximum Life\n</Item>\
             <ItemSet id=\"1\"><Slot name=\"Flask 1\" itemId=\"1\" active=\"true\"/><Slot name=\"Ring 1\" itemId=\"2\"/></ItemSet>",
        )
        .replace("<Config/>", "<Config><Input name=\"conditionEnemyShocked\" boolean=\"true\"/><Input name=\"conditionShockEffect\" number=\"50\"/></Config>")
}

/// The Fireball witch holding a shield and nothing in the main hand.
fn with_shield() -> String {
    include_str!("fixtures/fireball-witch.xml").replace(
        "<ItemSet id=\"1\"/>",
        "<Item id=\"1\">Rarity: RARE\nTest Wall\nSplintered Tower Shield\n+500 to Armour\n</Item>\
         <ItemSet id=\"1\"><Slot name=\"Weapon 2\" itemId=\"1\"/></ItemSet>",
    )
}

#[test]
fn modes_clear_assumptions_and_leave_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = witch_with_flask();
    let before = engine.load_build(&xml).expect("build loads");
    let dps = |mode| {
        let r = engine.passives(&xml, mode).expect("passives");
        r["before"]["CombinedDPS"].as_f64().unwrap()
    };
    let (configured, conservative, boss) = (dps(Mode::Configured), dps(Mode::Conservative), dps(Mode::Boss));
    assert_eq!(Some(configured), before.stats.get("CombinedDPS").copied());
    assert!(conservative < configured, "no shocked enemy: {conservative} < {configured}");
    assert!(boss < conservative, "uber boss: {boss} < {conservative}");
    let trial = engine.try_item(&xml, RING, Mode::Boss).expect("item tried");
    assert_eq!(trial.before["CombinedDPS"], boss, "the item check calculates in the mode asked");
    assert_eq!(trial.slots.len(), 2);
    let analysis = engine.analyse(&xml, Mode::Boss).expect("analysed");
    assert_eq!(analysis["cleared"], serde_json::json!(["Is the enemy Shocked?", "Effect of Shock: 50"]));
    assert_eq!(analysis["mode"], "boss");
    assert_eq!(analysis["uber"]["CombinedDPS"], boss, "the uber row clears the assumptions too");
    assert_eq!(engine.load_build(&xml).expect("build loads again").stats, before.stats);
}

#[test]
fn tries_uniques_and_ranks_flask_mods() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = witch_with_flask();
    let before = engine.load_build(&xml).expect("build loads");
    let names = ["Kaom's Heart", "Le Heup of All", "Not A Real Unique"].map(String::from);
    let result = engine.upgrades(&xml, Mode::Configured, &names).expect("upgrades");

    assert_eq!(result["missing"], serde_json::json!(["Not A Real Unique"]));
    let uniques = result["uniques"].as_array().expect("uniques");
    let slots_of = |name: &str| -> Vec<&str> {
        uniques.iter().filter(|u| u["name"].as_str().unwrap().starts_with(name)).map(|u| u["slot"].as_str().unwrap()).collect()
    };
    assert_eq!(slots_of("Kaom's Heart"), ["Body Armour"]);
    assert_eq!(slots_of("Le Heup of All"), ["Ring 1", "Ring 2"]);
    let kaom = uniques.iter().find(|u| u["slot"] == "Body Armour").unwrap();
    assert!(kaom["stats"]["Life"].as_f64().unwrap() > before.stats["Life"] + 400.0);
    let ring1 = uniques.iter().find(|u| u["slot"] == "Ring 1").unwrap();
    assert_eq!(ring1["replaces"], "Test Loop, Gold Ring");

    let flasks = result["flasks"].as_array().expect("flasks");
    assert_eq!(flasks.len(), 1);
    assert_eq!(flasks[0]["slot"], "Flask 1");
    assert_eq!(flasks[0]["active"], true);
    let plain = flasks[0]["plain"]["CombinedDPS"].as_f64().unwrap();
    let prefixes = flasks[0]["prefixes"].as_array().unwrap();
    assert!(prefixes.iter().any(|p| p["stats"]["CombinedDPS"].as_f64().unwrap() > plain), "more flask effect, more cast speed");
    assert!(!flasks[0]["suffixes"].as_array().unwrap().is_empty());

    assert_eq!(engine.load_build(&xml).expect("build loads again").stats, before.stats);
}

#[test]
fn calculates_sets_of_uniques_worn_together() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = witch_with_flask();
    let before = engine.load_build(&xml).expect("build loads");
    let piece = |name: &str, base: &str, slot: &str| serde_json::json!({ "name": name, "base": base, "slotName": slot });
    let kaom = piece("Kaom's Heart", "Glorious Plate", "Body Armour");
    let ring = |slot| piece("Le Heup of All", "Iron Ring", slot);
    let shield = piece("Lioneye's Remorse", "Pinnacle Tower Shield", "Weapon 2");
    let bow = piece("Death's Harp", "Death Bow", "Weapon 1");
    let sets = serde_json::json!([[], [kaom], [ring("Ring 1")], [kaom, ring("Ring 1"), ring("Ring 2")], [bow, shield], [piece("Not A Real Unique", "Iron Ring", "Ring 1")]]);
    let results = engine.item_sets(&xml, Mode::Configured, &sets).expect("sets");
    let life = |i: usize| results[i]["stats"]["Life"].as_f64().expect("a set that can be worn");

    assert_eq!(life(0), before.stats["Life"], "an empty set is the build itself");
    let names = ["Kaom's Heart", "Le Heup of All"].map(String::from);
    let trials = engine.upgrades(&xml, Mode::Configured, &names).expect("upgrades");
    let alone = |slot: &str| trials["uniques"].as_array().unwrap().iter().find(|u| u["slot"] == slot).unwrap()["stats"].clone();
    assert_eq!(results[1]["stats"], alone("Body Armour"), "one item: as the advisor tries it");
    assert_eq!(results[2]["stats"], alone("Ring 1"));
    let dex = |i: usize| results[i]["stats"]["Dex"].as_f64().unwrap();
    assert!(dex(3) > dex(2) && dex(2) > dex(1), "both rings count: {} > {} > {}", dex(3), dex(2), dex(1));
    assert!(life(3) > life(2) + 400.0, "and the armour");
    assert!(results[4].get("stats").is_none(), "a shield doesn't go with a bow");
    assert!(results[5].get("stats").is_none(), "an unknown item can't be tried");
    assert_eq!(engine.load_build(&xml).expect("build loads again").stats, before.stats);
}

#[test]
fn a_two_handed_weapon_in_a_set_takes_the_off_hand_off() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = with_shield();
    let shielded = engine.load_build(&xml).expect("build loads");
    assert!(shielded.stats["Armour"] > 0.0, "the shield counts");
    let sets = serde_json::json!([[{ "name": "Death's Harp", "base": "Death Bow", "slotName": "Weapon 1" }]]);
    let results = engine.item_sets(&xml, Mode::Configured, &sets).expect("sets");
    assert_eq!(results[0]["removed"], serde_json::json!(["Weapon 2"]));
    assert_eq!(results[0]["stats"]["Armour"], 0.0);
    assert_eq!(engine.load_build(&xml).expect("build loads again").stats, shielded.stats);
}

#[test]
fn makes_a_weighted_rare_search_for_a_slot() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = witch_with_flask();
    let weights = [StatWeight { stat: "CombinedDPS".into(), weight_mult: 1.0 }];
    let search = engine.rare_search(&xml, Mode::Conservative, "Ring 1", &weights).expect("search");
    let query: serde_json::Value = serde_json::from_str(&search.query).expect("query is JSON");
    assert_eq!(query["query"]["filters"]["type_filters"]["filters"]["category"]["option"], "accessory.ring");
    assert_eq!(query["query"]["stats"][0]["type"], "weight");
    assert!(!query["query"]["stats"][0]["filters"].as_array().unwrap().is_empty());
    let err = engine.rare_search(&xml, Mode::Conservative, "Ring 9", &weights).unwrap_err();
    assert!(err.contains("Ring 9"), "{err}");
}

#[test]
fn compares_a_build_with_a_target_slot_by_slot() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let mine = include_str!("fixtures/fireball-witch.xml");
    let target = witch_with_flask();
    let dps = |v: &serde_json::Value| v["CombinedDPS"].as_f64().unwrap();

    // calculate: the mode applies, and no skill part (JSON null) leaves the skill as it is.
    let configured = engine.calculate(&target, Mode::Configured, None).expect("calculated");
    let conservative = engine.calculate(&target, Mode::Conservative, None).expect("calculated");
    assert_eq!(configured["skill"]["name"], "Fireball");
    assert!(dps(&conservative["stats"]) < dps(&configured["stats"]), "shock cleared");

    let c = engine.compare(mine, &target, Mode::Configured, None).expect("compared");
    assert_eq!(dps(&c["target"]["stats"]), dps(&configured["stats"]));
    let slots: Vec<&str> = c["slots"].as_array().unwrap().iter().map(|s| s["slot"].as_str().unwrap()).collect();
    assert_eq!(slots, ["Flask 1", "Ring 1"], "only the target holds items");
    let ring = &c["slots"][1];
    assert_eq!(ring["target"]["name"], "Test Loop, Gold Ring");
    assert!(ring["mine"].is_null());
    assert!(ring["intoMine"]["Life"].as_f64().unwrap() > c["mine"]["stats"]["Life"].as_f64().unwrap() + 49.0);
    assert!(ring["intoTarget"].is_null(), "I have no ring to put in theirs");
    let config: Vec<&str> = c["config"].as_array().unwrap().iter().map(|d| d["var"].as_str().unwrap()).collect();
    assert_eq!(config, ["conditionEnemyShocked", "conditionShockEffect"]);
    assert_eq!(c["config"][0]["target"], "true");
    assert!(c["config"][0]["mine"].is_null());

    // Both builds load as they were afterwards.
    assert_eq!(engine.load_build(mine).expect("loads").stats, engine.load_build(mine).expect("loads again").stats);
    assert_eq!(dps(&engine.calculate(&target, Mode::Configured, None).unwrap()["stats"]), dps(&configured["stats"]));
}

#[test]
fn audits_charges_flasks_and_warnings_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = witch_with_flask();
    let before = engine.load_build(&xml).expect("build loads");
    let a = engine.audit(&xml).expect("audited");

    let vars: Vec<&str> = a["options"].as_array().unwrap().iter().map(|o| o["var"].as_str().unwrap()).collect();
    assert!(vars.contains(&"usePowerCharges"), "{vars:?}");
    let power = a["options"].as_array().unwrap().iter().find(|o| o["var"] == "usePowerCharges").unwrap();
    assert_eq!(power["current"], "false");
    assert_eq!(power["tries"][0]["value"], "true");
    assert!(power["tries"][0]["stats"]["CombinedDPS"].as_f64().unwrap() > a["before"]["CombinedDPS"].as_f64().unwrap(), "power charges add crit");

    let flask = &a["flasks"][0];
    assert_eq!(flask["slot"], "Flask 1");
    assert_eq!(flask["kind"], "Utility");
    assert!(flask["without"]["CombinedDPS"].is_number());
    let bases: Vec<&str> = flask["alternatives"].as_array().unwrap().iter().map(|x| x["base"].as_str().unwrap()).collect();
    assert!(bases.contains(&"Sulphur Flask") && bases.contains(&"Silver Flask"), "{bases:?}");
    assert!(a["dotCap"].as_f64().unwrap() > 1e7);
    assert!(a["text"]["gems"].as_array().unwrap().iter().any(|g| g == "Fireball"));
    assert_eq!(engine.load_build(&xml).expect("loads again").stats, before.stats);
}

/// The witch with Summon Raging Spirit as her main skill: PoB calculates the
/// minions in `output.Minion`, and the player's own DPS is 0.
fn witch_with_spirits() -> String {
    include_str!("fixtures/fireball-witch.xml").replace(
        r#"<Gem nameSpec="Fireball" skillId="Fireball" gemId="Metadata/Items/Gems/SkillGemFireball""#,
        r#"<Gem nameSpec="Summon Raging Spirit" skillId="SummonRagingSpirit" gemId="Metadata/Items/Gems/SkillGemSummonRagingSpirit""#,
    )
}

#[test]
fn counts_minion_damage_as_the_builds() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = witch_with_spirits();
    let build = engine.load_build(&xml).expect("build loads");
    assert_eq!(build.main_skill.as_deref(), Some("Summon Raging Spirit"));
    let per = build.stats["MinionDPS"];
    let count = build.stats["MinionCount"];
    assert!(per > 0.0 && count >= 1.0, "{per} × {count}");
    assert_close(&build.stats, "CombinedDPS", per * count);
    assert_eq!(build.stats.get("MinionDamage"), Some(&1.0));
    assert!(build.stats.get("MinionMissing").is_none());

    // Every advisor sees it: the passive advisor's numbers are the minions' too.
    let passives = engine.passives(&xml, Mode::Configured).expect("passives");
    assert_eq!(passives["before"]["CombinedDPS"].as_f64(), Some(per * count));

    // The Fireball witch deals her own damage: no minion keys.
    let fireball = engine.load_build(include_str!("fixtures/fireball-witch.xml")).expect("loads");
    assert!(fireball.stats.get("MinionDamage").is_none());
}

#[test]
fn says_when_a_minion_skill_has_no_minion() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    // Raise Spectre with no spectre chosen, as poe.ninja's ladder exports it.
    let xml = include_str!("fixtures/fireball-witch.xml").replace(
        r#"<Gem nameSpec="Fireball" skillId="Fireball" gemId="Metadata/Items/Gems/SkillGemFireball""#,
        r#"<Gem nameSpec="Raise Spectre" skillId="RaiseSpectre" gemId="Metadata/Items/Gems/SkillGemRaiseSpectre""#,
    );
    let build = engine.load_build(&xml).expect("build loads");
    assert_eq!(build.stats.get("MinionMissing"), Some(&1.0));
    assert_eq!(build.stats.get("CombinedDPS"), Some(&0.0));
    let calculated = engine.calculate(&xml, Mode::Conservative, None).expect("calculated");
    assert_eq!(calculated["stats"]["MinionMissing"], 1.0);
}

#[test]
fn adds_modifier_lines_and_says_which_pob_doesnt_understand() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let before = engine.load_build(xml).expect("build loads");
    let sets = vec![
        vec!["+100 to maximum Life".to_string()],
        vec!["+100 to maximum Life".to_string(), "Gain a Wickerman's blessing every Tuesday".to_string()],
        vec![],
    ];
    let r = engine.mod_sets(xml, Mode::Configured, &sets).expect("calculated");
    let life = |v: &serde_json::Value| v["Life"].as_f64().unwrap();
    assert_eq!(life(&r["before"]), before.stats["Life"]);
    assert!(life(&r["results"][0]["stats"]) > life(&r["before"]) + 99.0, "life added");
    assert_eq!(r["results"][0]["unparsed"], serde_json::json!([]));
    assert_eq!(r["results"][1]["unparsed"], serde_json::json!(["Gain a Wickerman's blessing every Tuesday"]));
    assert_eq!(life(&r["results"][2]["stats"]), life(&r["before"]));
    // The custom lines are gone afterwards.
    assert_eq!(engine.load_build(xml).expect("loads again").stats, before.stats);
    let again = engine.mod_sets(xml, Mode::Configured, &[vec![]]).expect("calculated");
    assert_eq!(life(&again["results"][0]["stats"]), before.stats["Life"]);
}

#[test]
fn lists_every_skill_with_its_dps_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let before = engine.load_build(xml).expect("build loads");
    let s = engine.skills(xml).expect("skills");
    let skills = s["skills"].as_array().expect("skills list");
    let main: Vec<_> = skills.iter().filter(|k| k["main"] == true).collect();
    assert_eq!(main.len(), 1);
    assert_eq!(main[0]["name"], "Fireball");
    assert!((main[0]["dps"].as_f64().unwrap() - before.stats["CombinedDPS"]).abs() < 1.0);
    assert!(main[0]["gems"].as_array().unwrap().iter().any(|g| g == "Fireball"));
    assert_eq!(engine.load_build(xml).expect("build loads again").stats, before.stats);
}

#[test]
fn audit_reports_sustain_and_no_burn_scenarios_without_self_damage() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let a = engine.audit(include_str!("fixtures/fireball-witch.xml")).expect("audited");
    assert!(a["sustain"]["base"]["Mana"].as_f64().unwrap() > 0.0);
    assert!(a["sustain"]["scenarios"].as_array().unwrap().is_empty());
}

#[test]
fn tries_enemy_and_player_conditions_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let before = engine.load_build(xml).expect("build loads");
    let shared = serde_json::json!({ "enemyIsBoss": "Boss" });
    let trials = serde_json::json!([
        { "enemyResist": { "Fire": 75 } },
        { "config": { "playerCursedWithConductivity": 15 } },
        { "lines": ["Not a modifier PoB knows"] },
    ]);
    let r = engine.trials(xml, Mode::Configured, &shared, &trials).expect("trials");
    let dps = |s: &serde_json::Value| s["CombinedDPS"].as_f64().unwrap();
    let base = &r["before"];
    let results = r["results"].as_array().unwrap();
    assert!(dps(&results[0]["stats"]) < dps(base) * 0.8, "fire resistance cuts a Fireball's DPS");
    assert!(results[1]["stats"]["LightningResist"].as_f64().unwrap() < base["LightningResist"].as_f64().unwrap());
    assert_eq!(results[2]["unparsed"][0], "Not a modifier PoB knows");
    assert_eq!(engine.load_build(xml).expect("build loads again").stats, before.stats);
}

#[test]
fn reads_link_skills_and_mercenary_lines() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let m = engine.mercenary(include_str!("fixtures/fireball-witch.xml")).expect("mercenary");
    assert!(m["life"].as_f64().unwrap() > 0.0);
    assert!(m["links"].as_array().unwrap().is_empty(), "the fixture has no Link skill");
    assert!(m["nodes"].as_array().unwrap().is_empty());
}

const MAP: &str = "Item Class: Maps
Rarity: Rare
Made-up Hollow
Cemetery Map
--------
Map Tier: 16
--------
Item Level: 83
--------
Players have 60% less Recovery Rate of Life and Energy Shield
Monsters reflect 18% of Elemental Damage
Players are Cursed with Elemental Weakness
Monsters have 70% increased Area of Effect
--------
Travel to this Map by using it in a personal Map Device.
";

#[test]
fn checks_readiness_against_bosses_and_a_copied_map_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let before = engine.load_build(xml).expect("build loads");
    let r = engine.readiness(xml, Some(MAP)).expect("readiness");
    let n = |v: &serde_json::Value| v.as_f64().unwrap_or(0.0);
    assert!(n(&r["mapping"]["CombinedDPS"]) > n(&r["pinnacle"]["CombinedDPS"]), "map monsters aren't bosses");
    assert!(n(&r["pinnacle"]["CombinedDPS"]) > n(&r["uber"]["CombinedDPS"]));
    let skills = r["bossSkills"].as_array().unwrap();
    let slam = skills.iter().find(|s| s["name"] == "Shaper Slam").expect("PoB's Shaper Slam preset");
    assert!(n(&slam["uber"]["totalTakenHit"]) > n(&slam["pinnacle"]["totalTakenHit"]), "the uber slam hits harder");
    let profane = r["mapMods"].as_array().unwrap().iter().find(|m| m["key"] == "Profane").unwrap();
    assert!(n(&profane["stats"]["TotalEHP"]) < n(&r["mapping"]["TotalEHP"]), "extra chaos damage lowers EHP");
    let map = &r["map"];
    assert_eq!(map["tier"], 16);
    let keys: Vec<&str> = map["mods"].as_array().unwrap().iter().map(|m| m["key"].as_str().unwrap()).collect();
    assert_eq!(keys, ["of Smothering", "Mirrored", "Cursed with Elemental Weakness"]);
    assert_eq!(map["mods"][1]["modelled"], false, "PoB doesn't calculate reflect");
    assert_eq!(map["unmatched"], serde_json::json!(["Monsters have 70% increased Area of Effect"]));
    assert!(n(&map["all"]["FireMaximumHitTaken"]) < n(&r["mapping"]["FireMaximumHitTaken"]), "the curse lowers resistances");
    assert_eq!(engine.load_build(xml).expect("build loads again").stats, before.stats);
}

#[test]
fn tries_every_map_mod_on_the_build_and_leaves_it_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml");
    let before = engine.load_build(xml).expect("build loads");
    let r = engine.map_mods(xml).expect("map mods");
    let n = |v: &serde_json::Value| v.as_f64().unwrap_or(0.0);
    let mods = r["mods"].as_array().unwrap();
    let find = |key: &str| mods.iter().find(|m| m["key"] == key).unwrap_or_else(|| panic!("no {key}"));
    assert!(mods.len() >= 30, "PoB's red map mods and the curses, got {}", mods.len());
    assert!(mods.iter().all(|m| m["lines"][0].is_string()), "every mod has its text");
    assert!(mods.iter().all(|m| m["key"] != "Mirrored"), "reflect isn't calculated, so it isn't listed");
    assert_eq!(find("of Stasis")["lines"][0], "Players cannot Regenerate Life, Mana or Energy Shield");
    assert!(n(&find("Savage")["stats"]["TotalEHP"]) < n(&r["base"]["TotalEHP"]), "more monster damage lowers EHP");
    assert!(n(&find("Cursed with Elemental Weakness")["stats"]["FireMaximumHitTaken"]) < n(&r["base"]["FireMaximumHitTaken"]));
    assert_eq!(engine.load_build(xml).expect("build loads again").stats, before.stats);
}

#[test]
fn raises_enemy_resistance_without_counting_the_builds_curse_twice() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    // The fixture with Flammability on the enemy: its -resistance is part of the enemy's total.
    let xml = include_str!("fixtures/fireball-witch.xml").replace(
        "\t\t</SkillSet>",
        "\t\t\t<Skill enabled=\"true\" mainActiveSkill=\"1\"><Gem nameSpec=\"Flammability\" skillId=\"Flammability\" gemId=\"Metadata/Items/Gems/SkillGemFlammability\" level=\"20\" quality=\"0\" enabled=\"true\"/></Skill>\n\t\t</SkillSet>",
    );
    assert!(xml.contains("Flammability"));
    let shared = serde_json::json!({ "enemyIsBoss": "Pinnacle" });
    let trials = serde_json::json!([{ "enemyResist": { "Fire": 20 } }, { "lines": ["Nearby Enemies have +20% to Fire Resistance"] }]);
    let r = engine.trials(&xml, Mode::Configured, &shared, &trials).expect("trials");
    let dps = |s: &serde_json::Value| s["CombinedDPS"].as_f64().unwrap();
    let raised = dps(&r["results"][0]["stats"]);
    let by_line = dps(&r["results"][1]["stats"]);
    assert!(raised < dps(&r["before"]), "more fire resistance means less damage");
    assert!((raised / by_line - 1.0).abs() < 0.01, "+20% resistance either way: {raised} vs {by_line}");
}

#[test]
fn cleans_up_passives_supports_and_costs_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir() else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let xml = include_str!("fixtures/fireball-witch.xml").replace(
        "level=\"20\" quality=\"20\" enabled=\"true\"/>\n",
        "level=\"20\" quality=\"20\" enabled=\"true\"/>\n\t\t\t\t<Gem nameSpec=\"Efficacy\" skillId=\"SupportEfficacy\" gemId=\"Metadata/Items/Gems/SupportGemEfficacy\" level=\"20\" quality=\"0\" enabled=\"true\"/>\n",
    );
    assert!(xml.contains("Efficacy"));
    let before = engine.load_build(&xml).expect("build loads");
    let r = engine.cleanup(&xml, Mode::Conservative).expect("cleanup");
    let n = |v: &serde_json::Value| v.as_f64().unwrap_or(0.0);
    let groups = r["groups"].as_array().unwrap();
    let fireball = groups.iter().find(|g| g["skills"][0]["name"] == "Fireball").expect("the Fireball group");
    assert!(n(&fireball["own"][0]["dps"]) > 0.0);
    let efficacy = r["supports"].as_array().unwrap().iter().find(|s| s["name"] == "Efficacy").expect("Efficacy measured");
    assert!(n(&efficacy["own"][0]["dps"]) < n(&fireball["own"][0]["dps"]), "Efficacy adds damage");
    for p in r["passives"].as_array().unwrap() {
        assert!(p["points"].as_u64().unwrap() >= 1 && p["stats"].is_object());
    }
    assert!(r["reserved"].is_array() && r["cross"].is_array());
    assert_eq!(engine.load_build(&xml).expect("build loads again").stats, before.stats);
}

// --- PoE2 (design doc §3.18) ---------------------------------------------------------

/// Made up: a level 90 Stormweaver casting Spark, without the campaign's rewards.
const STORMWEAVER: &str = include_str!("fixtures/poe2-stormweaver.xml");

#[test]
fn tells_the_games_apart() {
    assert_eq!(Game::of_build(STORMWEAVER), Game::Poe2);
    assert_eq!(Game::of_build(include_str!("fixtures/fireball-witch.xml")), Game::Poe1);
}

#[test]
fn calculates_a_poe2_build() {
    let Some(dir) = pob_dir_of(Game::Poe2) else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let build = engine.load_build(STORMWEAVER).expect("build loads");
    assert_eq!(build.main_skill.as_deref(), Some("Spark"));
    assert!(build.pob_version.as_deref().is_some_and(|v| v.starts_with("v0.")), "{:?}", build.pob_version);
    assert!((build.stats["CombinedDPS"] - 2993.76).abs() < 0.01, "{}", build.stats["CombinedDPS"]);
    assert!((build.stats["TotalEHP"] - 1955.58).abs() < 0.01, "{}", build.stats["TotalEHP"]);
    assert_eq!(build.stats["QuestRewardsMissing"], 19.0);
}

/// Made up: an Acolyte of Chayula whose passives include one with a choice of effects.
#[test]
fn counts_poe2_passives_whose_choice_is_missing() {
    let Some(dir) = pob_dir_of(Game::Poe2) else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let build = |overrides: &str| {
        format!(
            r#"<PathOfBuilding2>
<Build level="90" targetVersion="0_1" className="Monk" ascendClassName="Acolyte of Chayula" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="10" ascendancyInternalId="Monk3" nodes="1347,50098,47344,3781">{overrides}</Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"/></Skills><Items activeItemSet="1"><ItemSet id="1"/></Items><Config/>
</PathOfBuilding2>"#
        )
    };
    let missing = |xml: &str| engine.load_build(xml).expect("build loads").stats["ChoicesMissing"];
    assert_eq!(missing(&build("")), 1.0);
    assert_eq!(missing(&build(r#"<Overrides><VariantOverride nodeId="3781" effectId="48096"/></Overrides>"#)), 0.0);
}

#[test]
fn analyses_a_poe2_build_without_a_pantheon() {
    let Some(dir) = pob_dir_of(Game::Poe2) else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let analysis = engine.analyse(STORMWEAVER, Mode::Configured).expect("analysed");
    assert!(analysis.get("pantheonMajor").is_none_or(|p| p.is_null()));
    assert!(analysis["uber"]["CombinedDPS"].as_f64() < analysis["configured"]["CombinedDPS"].as_f64());
    let candidates = analysis["supports"]["candidates"].as_array().expect("supports to try");
    for lineage in [true, false] {
        assert!(candidates.iter().any(|c| c["lineage"] == lineage), "supports say whether they are lineage ({lineage})");
    }
}

#[test]
fn finds_poe2_passives_without_quest_rewards_and_leaves_the_build_unchanged() {
    let Some(dir) = pob_dir_of(Game::Poe2) else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let before = engine.load_build(STORMWEAVER).expect("build loads");
    let result = engine.passives(STORMWEAVER, Mode::Configured).expect("passives");
    let candidates = result["candidates"].as_array().expect("candidates");
    assert!(candidates.len() > 20, "{}", candidates.len());
    assert!(candidates.iter().all(|c| c["kind"] != "mastery"), "PoE2 has no masteries to pick");
    // The campaign's rewards are nodes worth nothing to a player who hasn't got them.
    let spirit = |s: &serde_json::Value| s["Spirit"].as_f64().unwrap_or(0.0);
    assert!(candidates.iter().all(|c| spirit(&c["stats"]) <= spirit(&result["before"]) + 29.0), "a quest reward is recommended");
    assert_eq!(engine.load_build(STORMWEAVER).expect("build loads again").stats, before.stats);
}

#[test]
fn names_poe2_passives_as_the_games_build_planner_does() {
    let Some(dir) = pob_dir_of(Game::Poe2) else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    let result = engine.passives(STORMWEAVER, Mode::Configured).expect("passives");
    assert_eq!(result["planner"]["ascendancy"], "Sorceress1");
    let allocated: Vec<&str> = result["planner"]["allocated"].as_array().expect("allocated").iter().map(|p| p["id"].as_str().expect("id")).collect();
    assert!(!allocated.is_empty());
    assert!(allocated.iter().all(|id| !id.ends_with("Start")), "{allocated:?}");
    for c in result["candidates"].as_array().expect("candidates") {
        let path = c["path"].as_array().expect("path");
        assert_eq!(path.len(), c["via"].as_array().expect("via").len() + 1, "{c}");
        assert!(path.iter().all(|id| !allocated.contains(&id.as_str().expect("id"))), "{c}");
    }
}

#[test]
fn tries_poe2_items_and_uniques() {
    let Some(dir) = pob_dir_of(Game::Poe2) else { return };
    let engine = Engine::start(&dir).expect("engine starts");
    // Both slots hold a ring with less life than this one.
    let ring = RING.replace("Gold Ring", "Ruby Ring").replace("+50 to", "+150 to");
    let trial = engine.try_item(STORMWEAVER, &ring, Mode::Configured).expect("item tried");
    assert_eq!(trial.slots.iter().map(|s| s.slot.as_str()).collect::<Vec<_>>(), ["Ring 1", "Ring 2"]);
    for slot in &trial.slots {
        assert!(slot.replaces.is_some() && slot.stats["Life"] > trial.before["Life"] + 49.0, "life goes up in {}", slot.slot);
    }

    let names = ["Kaom's Heart", "Not A Real Unique"].map(String::from);
    let result = engine.upgrades(STORMWEAVER, Mode::Configured, &names).expect("upgrades");
    assert_eq!(result["missing"], serde_json::json!(["Not A Real Unique"]));
    assert_eq!(result["uniques"][0]["slot"], "Body Armour");
    let kaom = &result["uniques"][0];
    let sets = serde_json::json!([[{ "name": kaom["name"], "base": kaom["base"], "slotName": "Body Armour" }]]);
    let together = engine.item_sets(STORMWEAVER, Mode::Configured, &sets).expect("sets");
    assert_eq!(together[0]["stats"], kaom["stats"], "one item: as the advisor tries it");

    let weights = [StatWeight { stat: "CombinedDPS".into(), weight_mult: 1.0 }];
    let search = engine.rare_search(STORMWEAVER, Mode::Conservative, "Ring 1", &weights).expect("search");
    let query: serde_json::Value = serde_json::from_str(&search.query).expect("query is JSON");
    assert_eq!(query["query"]["filters"]["type_filters"]["filters"]["category"]["option"], "accessory.ring");
}
