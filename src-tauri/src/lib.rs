mod account;

use std::path::Path;
use std::sync::OnceLock;

use pob_engine::{Analysis, BuildStats, Compared, Engine, Game, ItemTrial, Mode, Passives, RareSearch, StatWeight, Upgrades};
use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

/// Must match `DB_URL` in src/data/db.ts.
pub const DB_URL: &str = "sqlite:poecheetah.db";

/// Migrations live in src/data/migrations so the TypeScript tests run the same SQL.
pub fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "builds",
            sql: include_str!("../../src/data/migrations/0001_builds.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "stash snapshots",
            sql: include_str!("../../src/data/migrations/0002_stash_snapshots.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "pob version",
            sql: include_str!("../../src/data/migrations/0003_pob_version.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

/// Each game's Path of Building, started once when first needed (it takes a
/// few seconds and some hundred MB) and kept running.
static POE1_ENGINE: OnceLock<Result<Engine, String>> = OnceLock::new();
static POE2_ENGINE: OnceLock<Result<Engine, String>> = OnceLock::new();

fn pob_dir(app: &tauri::AppHandle, game: Game) -> Result<std::path::PathBuf, String> {
    app.path()
        .resource_dir()
        .map(|dir| dir.join(game.pob_folder()))
        .map_err(|e| format!("Could not find the app's files: {e}"))
}

fn engine(app: &tauri::AppHandle, game: Game) -> Result<&'static Engine, String> {
    match game {
        Game::Poe1 => &POE1_ENGINE,
        Game::Poe2 => &POE2_ENGINE,
    }
    .get_or_init(|| Engine::start(&pob_dir(app, game)?))
    .as_ref()
    .map_err(Clone::clone)
}

/// The engine for a build's own game.
fn engine_for(app: &tauri::AppHandle, xml: &str) -> Result<&'static Engine, String> {
    engine(app, Game::of_build(xml))
}

/// Starts a game's Path of Building in the background, so the first calculation is quick.
#[tauri::command]
fn pob_warm(app: tauri::AppHandle, game: Game) {
    std::thread::spawn(move || {
        let _ = engine(&app, game);
    });
}

/// The bundled Path of Building release for a game (e.g. "v2.68.1"), read without starting it.
#[tauri::command]
fn pob_version(app: tauri::AppHandle, game: Game) -> Result<String, String> {
    std::fs::read_to_string(pob_dir(&app, game)?.join("VERSION"))
        .map(|v| v.trim().to_string())
        .map_err(|e| format!("Could not read the bundled Path of Building version: {e}"))
}

/// Calculates a build (PoB XML from a decoded PoB code) with Path of Building.
#[tauri::command]
async fn pob_calculate(app: tauri::AppHandle, xml: String) -> Result<BuildStats, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.load_build(&xml))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Calculates the build with an item (text copied in game or from the trade
/// site) in each slot it fits, with the config in `mode` (item check).
#[tauri::command]
async fn pob_try_item(app: tauri::AppHandle, xml: String, item: String, mode: Mode) -> Result<ItemTrial, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.try_item(&xml, &item, mode))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Honest DPS, boss check, pantheon and support gem ranking (tens of seconds);
/// supports ranked with the config in `mode`.
#[tauri::command]
async fn pob_analyse(app: tauri::AppHandle, xml: String, mode: Mode) -> Result<Analysis, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.analyse(&xml, mode))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Every passive worth taking next, calculated with its path (passive advisor).
#[tauri::command]
async fn pob_passives(app: tauri::AppHandle, xml: String, mode: Mode) -> Result<Passives, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.passives(&xml, mode))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Unique items (names from poe.ninja) tried in every slot, and flask mods (item upgrade advisor).
#[tauri::command]
async fn pob_upgrades(app: tauri::AppHandle, xml: String, mode: Mode, uniques: Vec<String>) -> Result<Upgrades, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.upgrades(&xml, mode, &uniques))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Sets of uniques worn together (budget upgrade sets).
#[tauri::command]
async fn pob_item_sets(app: tauri::AppHandle, xml: String, mode: Mode, sets: serde_json::Value) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.item_sets(&xml, mode, &sets))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// PoB's weighted trade search for a rare in one slot.
#[tauri::command]
async fn pob_rare_search(
    app: tauri::AppHandle,
    xml: String,
    mode: Mode,
    slot: String,
    weights: Vec<StatWeight>,
) -> Result<RareSearch, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.rare_search(&xml, mode, &slot, &weights))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// A build's numbers with the config in `mode`, the main skill in part `skill_part` if given (build comparison).
#[tauri::command]
async fn pob_calculate_mode(app: tauri::AppHandle, xml: String, mode: Mode, skill_part: Option<u32>) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.calculate(&xml, mode, skill_part))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// My build against a target build (a guide, a ladder character), slot by slot.
#[tauri::command]
async fn pob_compare(
    app: tauri::AppHandle,
    xml: String,
    target: String,
    mode: Mode,
    target_skill_part: Option<u32>,
) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if Game::of_build(&xml) != Game::of_build(&target) {
            return Err("Those builds are for different games: compare a PoE1 build with PoE1 builds and a PoE2 build with PoE2 builds.".into());
        }
        engine_for(&app, &xml)?.compare(&xml, &target, mode, target_skill_part)
    })
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// The build with each set of modifier lines added (3.30 Wickerman body parts).
#[tauri::command]
async fn pob_mod_sets(app: tauri::AppHandle, xml: String, mode: Mode, sets: Vec<Vec<String>>) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.mod_sets(&xml, mode, &sets))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// The build audit: charges, conditions, stance, flasks and PoB's warnings.
#[tauri::command]
async fn pob_audit(app: tauri::AppHandle, xml: String) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.audit(&xml))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// The build against changed enemies or conditions on the player (3.30 Fates).
#[tauri::command]
async fn pob_trials(app: tauri::AppHandle, xml: String, mode: Mode, shared: serde_json::Value, trials: serde_json::Value) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.trials(&xml, mode, &shared, &trials))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Endgame readiness: maps, PoB's boss skills, red map mods and a copied map (design doc §3.15).
#[tauri::command]
async fn pob_readiness(app: tauri::AppHandle, xml: String, map_text: Option<String>) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.readiness(&xml, map_text.as_deref()))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Every map mod PoB calculates, one at a time on the build (design doc §3.17).
#[tauri::command]
async fn pob_map_mods(app: tauri::AppHandle, xml: String) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.map_mods(&xml))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Build cleanup: dead passives and supports, cross-skill effects, every skill's cost (design doc §3.1, §3.9, §3.14).
#[tauri::command]
async fn pob_cleanup(app: tauri::AppHandle, xml: String, mode: Mode) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.cleanup(&xml, mode))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Link skill buffs and mercenary lines (3.30 Luminary; PoB has no mercenary actor).
#[tauri::command]
async fn pob_mercenary(app: tauri::AppHandle, xml: String) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.mercenary(&xml))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Every skill group's DPS when it is the main skill, and PoB's Full DPS.
#[tauri::command]
async fn pob_skills(app: tauri::AppHandle, xml: String) -> Result<Compared, String> {
    tauri::async_runtime::spawn_blocking(move || engine_for(&app, &xml)?.skills(&xml))
        .await
        .map_err(|e| format!("Path of Building stopped: {e}"))?
}

/// Folders, on any drive, that hold the games' own folders: standalone installs
/// and Steam libraries (run tracker, design doc §3.4).
const INSTALL_FOLDERS: [&str; 10] = [
    r"Program Files (x86)\Grinding Gear Games",
    r"Program Files\Grinding Gear Games",
    r"Grinding Gear Games",
    r"Games\Grinding Gear Games",
    r"Games",
    r"Program Files (x86)\Steam\steamapps\common",
    r"Program Files\Steam\steamapps\common",
    r"Steam\steamapps\common",
    r"SteamLibrary\steamapps\common",
    r"Games\SteamLibrary\steamapps\common",
];

/// The logs of the games installed in `dir`: "Path of Exile", "Path of Exile 2"
/// and folder names that go on from those. Only names are looked at.
fn game_logs_in(dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut logs: Vec<String> = entries
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().to_lowercase().starts_with("path of exile"))
        .map(|e| e.path().join("logs").join("Client.txt"))
        .filter(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    logs.sort();
    logs
}

/// The games' `Client.txt` files found on this computer: in the usual places,
/// and next to the game whose log is `known` (the other game is often there).
#[tauri::command]
async fn log_candidates(known: Option<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // <folder>\Path of Exile\logs\Client.txt
        let beside = known.as_deref().filter(|p| log_path_allowed(p)).and_then(|p| Path::new(p).ancestors().nth(3));
        let mut logs = beside.map(game_logs_in).unwrap_or_default();
        for drive in ('C'..='Z').map(|d| format!(r"{d}:\")).filter(|d| Path::new(d).is_dir()) {
            for folder in INSTALL_FOLDERS {
                for log in game_logs_in(&Path::new(&drive).join(folder)) {
                    if !logs.iter().any(|l| l.eq_ignore_ascii_case(&log)) {
                        logs.push(log);
                    }
                }
            }
        }
        logs
    })
    .await
    .map_err(|e| format!("Could not look for the game's log: {e}"))
}

/// The file name of a build file: the build's name without characters Windows
/// refuses. Always starts with "POE Cheetah", so it can't replace another file.
fn build_file_name(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c }).take(80).collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    let clean = clean.trim_end_matches('.').trim_end();
    if clean.is_empty() { "POE Cheetah.build".into() } else { format!("POE Cheetah - {clean}.build") }
}

/// Writes a build file into PoE2's build planner folder under `documents`.
fn write_build_file(documents: &Path, name: &str, content: &str) -> Result<String, String> {
    serde_json::from_str::<serde_json::Value>(content).map_err(|e| format!("Not a build file: {e}"))?;
    let game = documents.join("My Games").join("Path of Exile 2");
    if !game.is_dir() {
        return Err(format!("Could not find PoE2's folder ({}). Start PoE2 once on this computer, then try again.", game.display()));
    }
    let folder = game.join("BuildPlanner");
    std::fs::create_dir_all(&folder).map_err(|e| format!("Could not create {}: {e}", folder.display()))?;
    let path = folder.join(build_file_name(name));
    std::fs::write(&path, content).map_err(|e| format!("Could not save {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

/// Saves a build for PoE2's in-game build planner (design doc §3.22); returns the file's path.
#[tauri::command]
async fn build_file_save(app: tauri::AppHandle, name: String, content: String) -> Result<String, String> {
    let documents = app.path().document_dir().map_err(|e| format!("Could not find your Documents folder: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || write_build_file(&documents, &name, &content))
        .await
        .map_err(|e| format!("Could not save the build file: {e}"))?
}

/// A chunk of the game log, from `from` to `to` (byte offsets); `size` is the file's size.
#[derive(Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LogChunk {
    text: String,
    from: u64,
    to: u64,
    size: u64,
}

/// Only the game's log may be read (design doc §4: Client.txt and nothing else).
fn log_path_allowed(path: &str) -> bool {
    Path::new(path).file_name().is_some_and(|n| n.eq_ignore_ascii_case("Client.txt"))
}

/// Reads the game log from byte `from` (new lines since the last read), or
/// its last `tail` bytes when `from` is missing, at most `max` bytes. The log
/// grows to hundreds of MB, so it's never read whole. A file smaller than
/// `from` was replaced: reading starts over. Lines cut at the start are dropped.
fn read_log(path: &str, from: Option<u64>, tail: u64, max: u64) -> Result<LogChunk, String> {
    use std::io::{Read, Seek, SeekFrom};
    if !log_path_allowed(path) {
        return Err(format!("Not the game's log (Client.txt): {path}"));
    }
    let mut file = std::fs::File::open(path).map_err(|e| format!("Could not open {path}: {e}"))?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let start = match from {
        Some(f) if f <= size => f,
        Some(_) => 0,
        None => size.saturating_sub(tail),
    };
    let len = (size - start).min(max);
    file.seek(SeekFrom::Start(start)).map_err(|e| e.to_string())?;
    let mut buf = vec![0; len as usize];
    file.read_exact(&mut buf).map_err(|e| e.to_string())?;
    // Start at a line: drop a partial first line when reading from the middle.
    let skip = if start > 0 && from.is_none() { buf.iter().position(|&b| b == b'\n').map_or(buf.len(), |i| i + 1) } else { 0 };
    // End at a line: keep a partial last line for the next read.
    let keep = buf.iter().rposition(|&b| b == b'\n').map_or(skip, |i| (i + 1).max(skip));
    let text = String::from_utf8_lossy(&buf[skip..keep]).into_owned();
    Ok(LogChunk { text, from: start + skip as u64, to: start + keep as u64, size })
}

/// The game log's new lines since `from`, or its last `tail` bytes (run tracker).
#[tauri::command]
async fn log_read(path: String, from: Option<u64>, tail: Option<u64>) -> Result<LogChunk, String> {
    tauri::async_runtime::spawn_blocking(move || read_log(&path, from, tail.unwrap_or(8 << 20), 16 << 20))
        .await
        .map_err(|e| format!("Could not read the log: {e}"))?
}

/// Sites the app reads market data from (design doc §4): public pages only, no login.
fn market_url_allowed(url: &str) -> bool {
    // For PoE2 only the economy pages poe.ninja supports for other apps (its docs/api).
    url.starts_with("https://poe.ninja/poe1/api/") || url.starts_with("https://poe.ninja/poe2/api/economy/")
}

/// Build links the app reads a PoB code from (design doc §3.0): pages that are
/// the code itself. poe.ninja's character data comes through `market_get`.
fn build_link_allowed(url: &str) -> bool {
    let raw = |prefix: &str| url.strip_prefix(prefix).is_some_and(|id| !id.is_empty() && !id.contains(['/', '?', '#']));
    raw("https://pastebin.com/raw/")
        || url
            .strip_prefix("https://pobb.in/")
            .and_then(|rest| rest.strip_suffix("/raw"))
            .is_some_and(|id| !id.is_empty() && !id.contains(['/', '?', '#']))
}

/// Fetches public market data (poe.ninja prices and leagues) as text.
#[tauri::command]
async fn market_get(url: String) -> Result<String, String> {
    if !market_url_allowed(&url) {
        return Err(format!("Not a market data address: {url}"));
    }
    fetch_text(&url).await
}

/// Fetches public market data that isn't text (poe.ninja's ladder search and
/// name dictionaries are binary), same addresses as `market_get`.
#[tauri::command]
async fn market_get_bytes(url: String) -> Result<Vec<u8>, String> {
    if !market_url_allowed(&url) {
        return Err(format!("Not a market data address: {url}"));
    }
    Ok(fetch(&url).await?.bytes().await.map_err(|e| format!("Could not read {url}: {e}"))?.to_vec())
}

/// Fetches the PoB code a build link holds (pobb.in or pastebin raw page).
#[tauri::command]
async fn build_link_get(url: String) -> Result<String, String> {
    if !build_link_allowed(&url) {
        return Err(format!("Not a build link the app reads: {url}"));
    }
    fetch_text(&url).await
}

async fn fetch_text(url: &str) -> Result<String, String> {
    fetch(url).await?.text().await.map_err(|e| format!("Could not read {url}: {e}"))
}

async fn fetch(url: &str) -> Result<reqwest::Response, String> {
    let client = reqwest::Client::builder()
        .user_agent(concat!(
            "POECheetah/",
            env!("CARGO_PKG_VERSION"),
            " (+https://github.com/SpectralInfinity/POECheetah)"
        ))
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let response = client.get(url).send().await.map_err(|e| format!("Could not reach {url}: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("{url} answered {status}"));
    }
    Ok(response)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // Only read: the item check watches for item text the player copies in game (design doc §3.3, §4).
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DB_URL, migrations())
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            pob_calculate,
            pob_try_item,
            pob_analyse,
            pob_passives,
            pob_upgrades,
            pob_item_sets,
            pob_rare_search,
            pob_calculate_mode,
            pob_compare,
            pob_audit,
            pob_mod_sets,
            pob_skills,
            pob_trials,
            pob_readiness,
            pob_map_mods,
            pob_cleanup,
            pob_mercenary,
            pob_version,
            pob_warm,
            market_get,
            market_get_bytes,
            build_link_get,
            log_candidates,
            log_read,
            build_file_save,
            account::poe_session_set,
            account::poe_session_clear,
            account::poe_session_status,
            account::poe_account_get
        ])
        .run(tauri::generate_context!())
        .expect("error while running POE Cheetah");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_are_numbered_in_order() {
        for (i, m) in migrations().iter().enumerate() {
            assert_eq!(m.version, i as i64 + 1);
        }
    }

    #[test]
    fn reads_only_the_game_log_whole_lines_from_an_offset_or_the_tail() {
        let dir = std::env::temp_dir().join(format!("poecheetah-log-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("Client.txt");
        std::fs::write(&path, "line one\nline two\nline thr").unwrap();
        let p = path.to_str().unwrap();

        let all = read_log(p, Some(0), 0, 1 << 20).unwrap();
        assert_eq!(all.text, "line one\nline two\n");
        assert_eq!((all.from, all.to, all.size), (0, 18, 26));
        // The partial last line comes with the next read, once finished.
        std::fs::write(&path, "line one\nline two\nline three\n").unwrap();
        let next = read_log(p, Some(all.to), 0, 1 << 20).unwrap();
        assert_eq!(next.text, "line three\n");
        // The tail starts at a whole line.
        let tail = read_log(p, None, 12, 1 << 20).unwrap();
        assert_eq!(tail.text, "line three\n");
        // A smaller file was replaced: start over.
        std::fs::write(&path, "new\n").unwrap();
        assert_eq!(read_log(p, Some(29), 0, 1 << 20).unwrap().text, "new\n");

        let other = dir.join("secrets.txt");
        std::fs::write(&other, "x\n").unwrap();
        assert!(read_log(other.to_str().unwrap(), Some(0), 0, 1 << 20).is_err());
        assert!(!log_path_allowed("C:\\Users\\me\\Documents\\notes.txt"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn finds_both_games_logs_in_an_install_folder() {
        let dir = std::env::temp_dir().join(format!("poecheetah-games-{}", std::process::id()));
        for game in ["Path of Exile", "Path of Exile 2", "Other Game"] {
            std::fs::create_dir_all(dir.join(game).join("logs")).unwrap();
            std::fs::write(dir.join(game).join("logs").join("Client.txt"), "x\n").unwrap();
        }
        // Installed but never started: no log yet.
        std::fs::create_dir_all(dir.join("Path of Exile 2 - test")).unwrap();
        let log = |game: &str| dir.join(game).join("logs").join("Client.txt").to_string_lossy().into_owned();
        assert_eq!(game_logs_in(&dir), [log("Path of Exile 2"), log("Path of Exile")]);
        assert!(game_logs_in(&dir.join("missing")).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn saves_build_files_only_in_poe2s_planner_folder() {
        assert_eq!(build_file_name(r"..\..\Null: Trap?."), "POE Cheetah - .. .. Null Trap.build");
        assert_eq!(build_file_name("  "), "POE Cheetah.build");
        let documents = std::env::temp_dir().join(format!("poecheetah-planner-{}", std::process::id()));
        assert!(write_build_file(&documents, "Trap", "{}").unwrap_err().contains("Start PoE2 once"));
        let game = documents.join("My Games").join("Path of Exile 2");
        std::fs::create_dir_all(&game).unwrap();
        assert!(write_build_file(&documents, "Trap", "not json").is_err());
        let path = write_build_file(&documents, "Trap", r#"{"name":"Trap"}"#).unwrap();
        assert_eq!(Path::new(&path), game.join("BuildPlanner").join("POE Cheetah - Trap.build"));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), r#"{"name":"Trap"}"#);
        std::fs::remove_dir_all(&documents).unwrap();
    }

    #[test]
    fn build_links_are_only_raw_code_pages() {
        assert!(build_link_allowed("https://pobb.in/AbC-12_x/raw"));
        assert!(build_link_allowed("https://pastebin.com/raw/Xy12Ab"));
        assert!(!build_link_allowed("https://pobb.in/AbC"));
        assert!(!build_link_allowed("https://pobb.in//raw"));
        assert!(!build_link_allowed("https://pobb.in/a/b/raw"));
        assert!(!build_link_allowed("https://pastebin.com/raw/"));
        assert!(!build_link_allowed("https://pastebin.com/raw/a/../b"));
        assert!(!build_link_allowed("http://pastebin.com/raw/Xy12Ab"));
        assert!(!build_link_allowed("https://pastebin.com.example.com/raw/Xy"));
    }

    #[test]
    fn market_data_comes_only_from_public_market_sites() {
        assert!(market_url_allowed(
            "https://poe.ninja/poe1/api/economy/stash/current/item/overview?league=Standard&type=SkillGem"
        ));
        assert!(market_url_allowed("https://poe.ninja/poe1/api/data/index-state"));
        assert!(market_url_allowed("https://poe.ninja/poe2/api/economy/leagues"));
        assert!(!market_url_allowed("https://poe.ninja/poe2/api/builds/x/character"));
        assert!(!market_url_allowed("https://www.pathofexile.com/character-window/get-stash-items"));
        assert!(!market_url_allowed("https://poe.ninja.example.com/poe1/api/"));
        assert!(!market_url_allowed("http://poe.ninja/poe1/api/data/index-state"));
    }
}
