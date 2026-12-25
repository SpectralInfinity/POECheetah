//! Dumps what the app's advice is made from, for one build, into one JSON file:
//! `cargo run --release --example advice -- build.xml out.json`
//!
//! Used by `npm run advice-review` (scripts/advice-review.mjs), which turns it into the
//! same advice the app shows, for the owner to grade. Two modes, like the app's default
//! goals: conservative (Balanced, without counting assumptions) and boss (Bossing).

use std::path::PathBuf;
use std::time::Instant;

use pob_engine::{Engine, Mode};
use serde_json::{json, Value};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (input, output) = match (args.get(1), args.get(2)) {
        (Some(i), Some(o)) => (i, o),
        _ => {
            eprintln!("usage: advice <build.xml> <out.json>");
            std::process::exit(2);
        }
    };
    let xml = std::fs::read_to_string(input).expect("read build XML");
    let pob = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join(pob_engine::Game::of_build(&xml).pob_folder());
    let engine = Engine::start(&pob).expect("start Path of Building");

    // Each part on its own: one that fails is recorded, the rest still run.
    let timed = |name: &str, f: &dyn Fn() -> Result<Value, String>| -> Value {
        let t = Instant::now();
        let v = f().unwrap_or_else(|e| json!({ "error": e }));
        eprintln!("{name}: {:.1}s", t.elapsed().as_secs_f32());
        v
    };
    let per_mode = |mode: Mode| {
        json!({
            "analysis": timed("analyse", &|| engine.analyse(&xml, mode)),
            "passives": timed("passives", &|| engine.passives(&xml, mode)),
        })
    };
    let out = json!({
        "build": timed("build", &|| engine.load_build(&xml).map(|b| serde_json::to_value(b).expect("build as JSON"))),
        "conservative": per_mode(Mode::Conservative),
        "boss": per_mode(Mode::Boss),
        "audit": timed("audit", &|| engine.audit(&xml)),
        "readiness": timed("readiness", &|| engine.readiness(&xml, None)),
        // Dead passives and supports, as the app's Cleanup screen checks them (assumptions not counted).
        "cleanup": timed("cleanup", &|| engine.cleanup(&xml, Mode::Conservative)),
    });
    std::fs::write(output, out.to_string()).expect("write JSON");
}
