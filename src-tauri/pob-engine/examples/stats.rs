//! Prints PoB's headline stats for a build XML file (a decoded PoB code):
//! `cargo run --release --example stats -- build.xml [--all | --item item.txt | --analyse | --passives
//!   | --upgrades [names.txt] | --item-sets | --rare SLOT | --compare target.xml | --calc | --audit | --skills | --mercenary | --readiness [map.txt] | --map-mods | --trials trials.json | --mods lines.txt] [--mode configured|conservative|boss] [--json out.json]`
//! `--upgrades` without a file tries every unique PoB knows. `--item-sets` answers lists of item
//! sets (JSON, one list per line on stdin) with their results, a line each.

use std::path::PathBuf;

fn main() {
    let path = std::env::args().nth(1).expect("usage: stats <build.xml>");
    let xml = std::fs::read_to_string(&path).expect("read build XML");
    let pob = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join(pob_engine::Game::of_build(&xml).pob_folder());
    let started = std::time::Instant::now();
    let engine = pob_engine::Engine::start(&pob).expect("start Path of Building");
    let loaded = std::time::Instant::now();
    let build = engine.load_build(&xml).expect("load build");
    println!("main skill: {}", build.main_skill.as_deref().unwrap_or("-"));
    let args: Vec<String> = std::env::args().collect();
    let mode = match args.iter().position(|a| a == "--mode").map(|i| args[i + 1].as_str()) {
        Some("boss") => pob_engine::Mode::Boss,
        Some("conservative") => pob_engine::Mode::Conservative,
        _ => pob_engine::Mode::Configured,
    };
    let write_json = |value: &serde_json::Value| {
        if let Some(i) = args.iter().position(|a| a == "--json") {
            std::fs::write(&args[i + 1], value.to_string()).expect("write JSON");
        }
    };
    if let Some(i) = args.iter().position(|a| a == "--compare") {
        let target = std::fs::read_to_string(&args[i + 1]).expect("read target XML");
        let t = std::time::Instant::now();
        let c = engine.compare(&xml, &target, mode, None).expect("compare");
        write_json(&c);
        let dps = |s: &serde_json::Value| s["CombinedDPS"].as_f64().unwrap_or(0.0);
        let (mine, theirs) = (dps(&c["mine"]["stats"]), dps(&c["target"]["stats"]));
        println!("mine {} ({}) {mine:.0} vs target {} ({}) {theirs:.0}", c["mine"]["skill"]["name"], c["mine"]["skill"]["part"],
            c["target"]["skill"]["name"], c["target"]["skill"]["part"]);
        for s in c["slots"].as_array().into_iter().flatten() {
            println!("{}: {} -> {}  into mine {:+.1}%  mine into target {:+.1}%", s["slot"], s["mine"]["name"], s["target"]["name"],
                (dps(&s["intoMine"]) / mine - 1.0) * 100.0, (dps(&s["intoTarget"]) / theirs - 1.0) * 100.0);
        }
        println!("config: {}", c["config"]);
        println!("compare {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--rare") {
        let t = std::time::Instant::now();
        let weights = [pob_engine::StatWeight { stat: "CombinedDPS".into(), weight_mult: 1.0 },
            pob_engine::StatWeight { stat: "TotalEHP".into(), weight_mult: 0.5 }];
        let search = engine.rare_search(&xml, mode, &args[i + 1], &weights).expect("rare search");
        println!("{}: {}", search.slot, search.query);
        println!("rare search {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if args.iter().any(|a| a == "--item-sets") {
        for line in std::io::stdin().lines() {
            let sets = serde_json::from_str(&line.expect("read sets")).expect("sets are JSON");
            println!("{}", engine.item_sets(&xml, mode, &sets).expect("item sets"));
        }
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--upgrades") {
        let names: Vec<String> = match args.get(i + 1).filter(|a| !a.starts_with("--")) {
            Some(file) => std::fs::read_to_string(file).expect("read names").lines().map(str::to_string).collect(),
            None => vec!["*".to_string()],
        };
        let t = std::time::Instant::now();
        let result = engine.upgrades(&xml, mode, &names).expect("upgrades");
        write_json(&result);
        let before = &result["before"];
        let gain = |c: &serde_json::Value, key: &str| {
            let (a, b) = (before[key].as_f64().unwrap_or(0.0), c["stats"][key].as_f64().unwrap_or(0.0));
            if a == 0.0 { 0.0 } else { (b - a) / a }
        };
        let mut rows: Vec<_> = result["uniques"].as_array().into_iter().flatten().collect();
        rows.sort_by(|a, b| (gain(b, "CombinedDPS") + gain(b, "TotalEHP")).total_cmp(&(gain(a, "CombinedDPS") + gain(a, "TotalEHP"))));
        for c in rows.iter().take(20) {
            println!("{:+.1}% DPS {:+.1}% EHP  {} in {} (replacing {})", gain(c, "CombinedDPS") * 100.0, gain(c, "TotalEHP") * 100.0,
                c["name"], c["slot"], c["replaces"]);
        }
        for f in result["flasks"].as_array().into_iter().flatten() {
            println!("{} {} (active {}): best prefix {} {}, best suffix {} {}", f["slot"], f["flask"], f["active"],
                f["prefixes"][0]["lines"], gain(&f["prefixes"][0], "CombinedDPS"), f["suffixes"][0]["lines"], gain(&f["suffixes"][0], "CombinedDPS"));
        }
        println!("{} trials, {} missing; upgrades {:.1}s", rows.len(), result["missing"].as_array().map_or(0, |a| a.len()), t.elapsed().as_secs_f32());
        return;
    }
    if args.iter().any(|a| a == "--passives") {
        let t = std::time::Instant::now();
        let passives = engine.passives(&xml, mode).expect("passives");
        write_json(&passives);
        let n = passives["candidates"].as_array().map_or(0, |a| a.len());
        let swaps = passives["masterySwaps"].as_array().map_or(0, |a| a.len());
        let before = &passives["before"];
        let mut rows: Vec<_> = passives["candidates"].as_array().into_iter().flatten().collect();
        let gain = |c: &serde_json::Value| {
            let (a, b) = (before["CombinedDPS"].as_f64().unwrap_or(0.0), c["stats"]["CombinedDPS"].as_f64().unwrap_or(0.0));
            if a == 0.0 { 0.0 } else { (b - a) / a / c["points"].as_f64().unwrap_or(1.0).max(1.0) }
        };
        rows.sort_by(|a, b| gain(b).total_cmp(&gain(a)));
        let show = |c: &&serde_json::Value| {
            println!("{:+.2}%/pt  {} pts  {} {}  {}", gain(c) * 100.0, c["points"], c["kind"], c["name"], c["lines"]);
        };
        rows.iter().take(15).for_each(show);
        println!("best mastery effects and ascendancy notables:");
        rows.iter().filter(|c| c["kind"] == "mastery" || c["kind"] == "ascendancy").take(5).for_each(show);
        println!("mastery swaps:");
        let mut swap_rows: Vec<_> = passives["masterySwaps"].as_array().into_iter().flatten().collect();
        swap_rows.sort_by(|a, b| gain(b).total_cmp(&gain(a)));
        swap_rows.iter().take(3).for_each(show);
        let mut kinds = std::collections::BTreeMap::new();
        for c in passives["candidates"].as_array().into_iter().flatten() {
            *kinds.entry(c["kind"].as_str().unwrap_or("?").to_string()).or_insert(0) += 1;
        }
        println!("{n} candidates {kinds:?}, {swaps} mastery swaps; used {} points, {} ascendancy, level {}",
            passives["pointsUsed"], passives["ascendancyUsed"], passives["level"]);
        println!("passives {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if args.iter().any(|a| a == "--analyse") {
        let t = std::time::Instant::now();
        let analysis = engine.analyse(&xml, mode).expect("analyse");
        let mut v = analysis.clone();
        for key in ["configured", "conservative", "uber"] {
            let stats = &analysis[key];
            v[key] = serde_json::json!({ "CombinedDPS": stats["CombinedDPS"], "TotalEHP": stats["TotalEHP"] });
        }
        println!("{}", serde_json::to_string_pretty(&v).unwrap());
        println!("analyse {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--item") {
        let item = std::fs::read_to_string(&args[i + 1]).expect("read item text");
        let trial = engine.try_item(&xml, &item, mode).expect("try item");
        write_json(&serde_json::to_value(&trial).expect("trial as JSON"));
        println!("item: {} (requires level {:?})", trial.item, trial.required_level);
        for slot in &trial.slots {
            println!("{} (replacing {}):", slot.slot, slot.replaces.as_deref().unwrap_or("nothing"));
            for key in ["CombinedDPS", "TotalEHP", "Life", "FireResist", "PhysicalMaximumHitTaken", "ColdMaximumHitTaken", "ChaosMaximumHitTaken", "Str", "ReqStr", "Int", "ReqInt"] {
                let (a, b) = (trial.before.get(key), slot.stats.get(key));
                println!("  {key}: {a:?} -> {b:?}");
            }
        }
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--mods") {
        // A file of modifier lines; a blank line starts the next set.
        let text = std::fs::read_to_string(&args[i + 1]).expect("read modifier lines");
        let sets: Vec<Vec<String>> = text.split("\n\n").map(|b| b.lines().map(str::to_string).filter(|l| !l.trim().is_empty()).collect()).collect();
        let r = engine.mod_sets(&xml, mode, &sets).expect("mod sets");
        write_json(&r);
        let get = |s: &serde_json::Value, k: &str| s[k].as_f64().unwrap_or(0.0);
        for (set, res) in sets.iter().zip(r["results"].as_array().unwrap()) {
            println!("{:?}: DPS {:+.1}% EHP {:+.1}% Life {:+.0} unparsed {}", set,
                (get(&res["stats"], "CombinedDPS") / get(&r["before"], "CombinedDPS").max(1e-9) - 1.0) * 100.0,
                (get(&res["stats"], "TotalEHP") / get(&r["before"], "TotalEHP") - 1.0) * 100.0,
                get(&res["stats"], "Life") - get(&r["before"], "Life"), res["unparsed"]);
        }
        return;
    }
    if args.iter().any(|a| a == "--audit") {
        let t = std::time::Instant::now();
        let a = engine.audit(&xml).expect("audit");
        write_json(&a);
        let dps = |s: &serde_json::Value| s["CombinedDPS"].as_f64().unwrap_or(0.0);
        let base = dps(&a["before"]);
        for o in a["options"].as_array().into_iter().flatten() {
            let tries: Vec<String> = o["tries"].as_array().into_iter().flatten()
                .map(|t| format!("{} {:+.1}%", t["value"], (dps(&t["stats"]) / base - 1.0) * 100.0)).collect();
            println!("{} = {}: {}", o["label"], o["current"], tries.join(", "));
        }
        for f in a["flasks"].as_array().into_iter().flatten() {
            println!("{} {} ({}): without {:+.1}%", f["slot"], f["name"], f["kind"], (dps(&f["without"]) / base - 1.0) * 100.0);
        }
        println!("warnings: {}", a["warnings"]);
        let net = |s: &serde_json::Value| s["LifeRegenRecovery"].as_f64().unwrap_or(0.0) - s["TotalBuildDegen"].as_f64().unwrap_or(0.0);
        println!("sustain: {}", a["sustain"]["base"]);
        for sc in a["sustain"]["scenarios"].as_array().into_iter().flatten() {
            println!("  {}: net {:+.0} life/s", sc["label"], net(&sc["stats"]));
        }
        println!("audit {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--trials") {
        // trials.json: { "shared": {config}, "trials": [ {config, lines, enemyResist, label} ] }
        let spec: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&args[i + 1]).expect("read trials")).expect("trials JSON");
        let r = engine.trials(&xml, mode, &spec["shared"], &spec["trials"]).expect("trials");
        write_json(&r);
        let show = |s: &serde_json::Value| format!("DPS {:.0} EHP {:.0} phys {:.0} fire {:.0} cold {:.0} light {:.0} chaos {:.0}",
            s["CombinedDPS"].as_f64().unwrap_or(0.0), s["TotalEHP"].as_f64().unwrap_or(0.0), s["PhysicalMaximumHitTaken"].as_f64().unwrap_or(0.0),
            s["FireMaximumHitTaken"].as_f64().unwrap_or(0.0), s["ColdMaximumHitTaken"].as_f64().unwrap_or(0.0),
            s["LightningMaximumHitTaken"].as_f64().unwrap_or(0.0), s["ChaosMaximumHitTaken"].as_f64().unwrap_or(0.0));
        println!("before: {}", show(&r["before"]));
        for (t, res) in spec["trials"].as_array().into_iter().flatten().zip(r["results"].as_array().into_iter().flatten()) {
            println!("{}: {} unparsed {}", t["label"], show(&res["stats"]), res["unparsed"]);
        }
        return;
    }
    if args.iter().any(|a| a == "--cleanup") {
        let t = std::time::Instant::now();
        let r = engine.cleanup(&xml, mode).expect("cleanup");
        write_json(&r);
        let n = |v: &serde_json::Value| v.as_f64().unwrap_or(0.0);
        println!("passives {} supports {} groups {} reserved {} cross {}", r["passives"].as_array().map_or(0, |a| a.len()),
            r["supports"].as_array().map_or(0, |a| a.len()), r["groups"].as_array().map_or(0, |a| a.len()), r["reserved"], r["cross"]);
        let _ = n;
        println!("cleanup {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if let Some(i) = args.iter().position(|a| a == "--readiness") {
        let map = args.get(i + 1).filter(|a| !a.starts_with("--")).map(|f| std::fs::read_to_string(f).expect("read map text"));
        let t = std::time::Instant::now();
        let r = engine.readiness(&xml, map.as_deref()).expect("readiness");
        write_json(&r);
        let n = |v: &serde_json::Value| v.as_f64().unwrap_or(0.0);
        for (label, s) in [("mapping", &r["mapping"]), ("pinnacle", &r["pinnacle"]), ("uber", &r["uber"])] {
            println!("{label}: DPS {:.0} duration {:.2} average hit {:.0} life {:.0} net regen {:.0}", n(&s["CombinedDPS"]),
                n(&s["Duration"]), n(&s["AverageHit"]), n(&s["Life"]), n(&s["NetLifeRegen"]));
        }
        for b in r["bossSkills"].as_array().into_iter().flatten() {
            println!("{} ({}): pinnacle {:.0} taken, {:.2} hits; uber {:.0} taken, {:.2} hits", b["name"], b["damageType"],
                n(&b["pinnacle"]["totalTakenHit"]), n(&b["pinnacle"]["NumberOfDamagingHits"]),
                n(&b["uber"]["totalTakenHit"]), n(&b["uber"]["NumberOfDamagingHits"]));
        }
        for m in r["mapMods"].as_array().into_iter().flatten() {
            println!("map mod {}: net regen {:.0} DPS {:.0} EHP {:.0}", m["key"], n(&m["stats"]["NetLifeRegen"]), n(&m["stats"]["CombinedDPS"]), n(&m["stats"]["TotalEHP"]));
        }
        println!("juiced (Smothering + Exposure): net regen {:.0}", n(&r["juiced"]["NetLifeRegen"]));
        if !r["map"].is_null() {
            println!("map tier {} mods {} unmatched {}", r["map"]["tier"], r["map"]["mods"], r["map"]["unmatched"]);
            for m in r["map"]["each"].as_array().into_iter().flatten() {
                println!("  {}: net regen {:.0} DPS {:.0}", m["key"], n(&m["stats"]["NetLifeRegen"]), n(&m["stats"]["CombinedDPS"]));
            }
            println!("  all: net regen {:.0} DPS {:.0}", n(&r["map"]["all"]["NetLifeRegen"]), n(&r["map"]["all"]["CombinedDPS"]));
        }
        println!("readiness {:.1}s", t.elapsed().as_secs_f32());
        return;
    }
    if args.iter().any(|a| a == "--map-mods") {
        let t = std::time::Instant::now();
        let r = engine.map_mods(&xml).expect("map mods");
        write_json(&r);
        println!("{} map mods {:.1}s", r["mods"].as_array().map_or(0, |a| a.len()), t.elapsed().as_secs_f32());
        return;
    }
    if args.iter().any(|a| a == "--mercenary") {
        let m = engine.mercenary(&xml).expect("mercenary");
        write_json(&m);
        println!("{}", serde_json::to_string_pretty(&m).unwrap());
        return;
    }
    if args.iter().any(|a| a == "--skills") {
        let s = engine.skills(&xml).expect("skills");
        write_json(&s);
        for k in s["skills"].as_array().into_iter().flatten() {
            println!("{}{} [{}] {}: DPS {:.0}{}", if k["main"] == true { "* " } else { "  " }, k["slot"], k["gems"], k["name"],
                k["dps"].as_f64().unwrap_or(0.0), if k["fullDps"] == true { " (Full DPS)" } else { "" });
        }
        println!("Full DPS {}", s["fullDps"]);
        return;
    }
    if args.iter().any(|a| a == "--calc") {
        let c = engine.calculate(&xml, mode, None).expect("calculate");
        write_json(&c);
        println!("{} ({}): DPS {} EHP {}", c["skill"]["name"], c["skill"]["part"], c["stats"]["CombinedDPS"], c["stats"]["TotalEHP"]);
        return;
    }
    if args.iter().any(|a| a == "--all") {
        for (key, value) in &build.stats {
            println!("{key}: {value}");
        }
        return;
    }
    for key in [
        "CombinedDPS", "TotalDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "Armour", "Evasion",
        "EffectiveBlockChance", "EffectiveSpellSuppressionChance", "FireResist", "ColdResist",
        "LightningResist", "ChaosResist", "PhysicalMaximumHitTaken", "FireMaximumHitTaken",
        "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
    ] {
        println!("{key}: {}", build.stats.get(key).map_or("-".to_string(), |v| format!("{v:.2}")));
    }
    for message in &build.messages {
        println!("PoB: {message}");
    }
    println!(
        "start {:.1}s, build {:.1}s",
        (loaded - started).as_secs_f32(),
        loaded.elapsed().as_secs_f32()
    );
}
