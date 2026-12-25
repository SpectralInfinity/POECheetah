import { useCallback, useEffect, useState } from "react";
import { APP_BUILD, APP_VERSION } from "../buildInfo";
import { decodeBuildCode, gameOfSummary, readBuildSummary } from "../core/buildCode";
import { GAMES, type Game } from "../core/game";
import { applyChoice } from "../core/compare";
import { outdated } from "../core/patch";
import {
  memoryBuildStore,
  sqlBuildStore,
  type BuildStore,
  type BuildVersion,
  type NewVersion,
  type SavedBuild,
} from "../data/builds";
import { isTauri, openDb } from "../data/db";
import { BuildView, type UpdateResult } from "./BuildView";
import { forgetBuildSettings } from "./buildSettings";
import { Earnings } from "./Earnings";
import { EarningsPoe2 } from "./EarningsPoe2";
import { describeBuild, message } from "./format";
import { savedLeague } from "./market";
import { analyse, bundledPobVersion, calculate, passives, rareSearch, upgrades, warmPob } from "./pob";
import { RunTracker } from "./Runs";
import { Screen, screenFor, type ScreenId } from "./screens";

/** Decodes a pasted code and calculates it with PoB. A PoB failure still saves the build, without stats. */
async function prepare(code: string): Promise<{ version: NewVersion; warning: string }> {
  const clean = code.replace(/\s+/g, "");
  const xml = await decodeBuildCode(clean);
  const summary = readBuildSummary(xml);
  try {
    const result = await calculate(applyChoice(xml));
    return {
      version: { code: clean, summary, mainSkill: result.mainSkill, stats: result.stats, pobVersion: result.pobVersion ?? null },
      warning: "",
    };
  } catch (e) {
    return {
      version: { code: clean, summary, mainSkill: null, stats: null },
      warning: `Saved, but Path of Building couldn't calculate it: ${message(e)}`,
    };
  }
}

const defaultName = (v: NewVersion) => {
  const cls = v.summary.ascendancy && v.summary.ascendancy !== "None" ? v.summary.ascendancy : v.summary.className;
  return v.mainSkill ? `${cls} – ${v.mainSkill}` : cls;
};

export function App() {
  const [store, setStore] = useState<BuildStore | null>(null);
  const [builds, setBuilds] = useState<SavedBuild[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [versions, setVersions] = useState<BuildVersion[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [bundled, setBundled] = useState<Partial<Record<Game, string>>>({});

  // The screen stays the same from build to build. The Play screen lives here, outside any build,
  // so following the game log and automatic snapshots go on while builds are switched or added.
  const [screen, setScreen] = useState<ScreenId>("overview");
  const [leagues, setLeagues] = useState<Record<Game, string>>(() => ({ poe1: savedLeague("poe1") ?? "", poe2: savedLeague("poe2") ?? "" }));
  const setLeague = useCallback((game: Game, league: string) => setLeagues((all) => ({ ...all, [game]: league })), []);
  const showScreen = (s: ScreenId) => {
    setScreen(s);
    document.documentElement.scrollTop = 0;
  };

  useEffect(() => {
    for (const game of ["poe1", "poe2"] as const) {
      bundledPobVersion(game).then((v) => v && setBundled((all) => ({ ...all, [game]: v })), () => {});
    }
  }, []);

  useEffect(() => {
    (async () => setStore(isTauri() ? sqlBuildStore(await openDb()) : memoryBuildStore()))().catch((e) =>
      setError(message(e)),
    );
  }, []);

  const refresh = useCallback(
    async (select?: number | null) => {
      if (!store) return;
      const list = await store.list();
      let id = select !== undefined ? select : await store.activeId();
      if (id === null || !list.some((b) => b.id === id)) id = list[0]?.id ?? null;
      await store.setActive(id);
      setBuilds(list);
      setActiveId(id);
      setVersions(id === null ? [] : await store.versions(id));
      if (list.length === 0) setAdding(true);
    },
    [store],
  );

  useEffect(() => {
    refresh().catch((e) => setError(message(e)));
  }, [refresh]);

  async function run(label: string, task: () => Promise<string | void>) {
    setBusy(label);
    setError("");
    try {
      const warning = await task();
      if (warning) setError(warning);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  const addBuild = (code: string, name: string) =>
    run("Calculating with Path of Building…", async () => {
      const { version, warning } = await prepare(code);
      const id = await store!.add(name.trim() || defaultName(version), version);
      forgetBuildSettings(id);
      setAdding(false);
      await refresh(id);
      return warning;
    });

  /** Says how it went, so the form can keep a code that wasn't saved and show why next to it. */
  const addVersion = async (code: string): Promise<UpdateResult> => {
    setBusy("Calculating with Path of Building…");
    setError("");
    try {
      const { version, warning } = await prepare(code);
      const [old, next] = [gameOfSummary(active!.latest.summary), gameOfSummary(version.summary)];
      if (old !== next) return { saved: false, text: `That's a ${GAMES[next].label} build, and this one is for ${GAMES[old].label}. Add it as a build of its own.` };
      const saved = await store!.addVersion(activeId!, version);
      await refresh(activeId);
      return { saved, text: saved ? warning : "That's the same code as the latest version." };
    } catch (e) {
      return { saved: false, text: message(e) };
    } finally {
      setBusy("");
    }
  };

  // Saved stats are the build as saved in its code; a chosen tier or main skill is calculated on its own.
  const recalculate = (v: BuildVersion) =>
    run("Calculating with Path of Building…", async () => {
      const result = await calculate(applyChoice(await decodeBuildCode(v.code)));
      await store!.setStats(v.id, result.mainSkill, result.stats, result.pobVersion);
      await refresh(activeId);
    });

  const active = builds.find((b) => b.id === activeId) ?? null;
  const bundledFor = (b: SavedBuild) => bundled[gameOfSummary(b.latest.summary)] ?? null;
  const stale = outdated(builds, bundledFor);
  const staleVersions = [...new Set(stale.map(bundledFor))].join(" and ");

  // The selected build's Path of Building starts in the background, so its first calculation is quick.
  const activeGame = active && gameOfSummary(active.latest.summary);
  useEffect(() => {
    if (activeGame) warmPob(activeGame);
  }, [activeGame]);

  // Patch impact (design doc §3.10): recalculate every build with the bundled PoB, keeping the old numbers.
  const recalculateAll = () =>
    run(`Recalculating ${stale.length} builds with Path of Building ${staleVersions}…`, async () => {
      const failed: string[] = [];
      for (const b of stale) {
        try {
          const result = await calculate(applyChoice(await decodeBuildCode(b.latest.code)));
          await store!.setStats(b.latest.id, result.mainSkill, result.stats, result.pobVersion);
        } catch {
          failed.push(b.name);
        }
      }
      await refresh(activeId);
      return failed.length ? `Path of Building couldn't calculate: ${failed.join(", ")}.` : "";
    });

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1>POE Cheetah</h1>
        <h2>Builds</h2>
        <ul className="build-list">
          {builds.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className={b.id === activeId && !adding ? "build-item active" : "build-item"}
                onClick={() => {
                  setAdding(false);
                  refresh(b.id).catch((e) => setError(message(e)));
                }}
              >
                <span className="build-name">{b.name}</span>
                <span className="muted small">{gameOfSummary(b.latest.summary) === "poe2" ? "PoE2 · " : ""}{describeBuild(b.latest.summary)}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="secondary" onClick={() => setAdding(true)} disabled={!store}>
          + Add build
        </button>
        <footer className="muted small">
          v{APP_VERSION} · {APP_BUILD}
          <br />
          Not affiliated with Grinding Gear Games.
        </footer>
      </aside>

      <main className="main">
        {busy && <p className="busy">{busy}</p>}
        {error && <p className="error">{error}</p>}
        {stale.length > 0 && !adding && (
          <section className="panel">
            <p className="small">
              Path of Building was updated to {staleVersions}. {stale.length === 1 ? "1 saved build was" : `${stale.length} saved builds were`}{" "}
              calculated with an older version: recalculate to see what the update (a game patch) changed for each.
            </p>
            <div className="actions">
              <button type="button" onClick={recalculateAll} disabled={!store || busy !== ""}>
                Recalculate {stale.length === 1 ? "it" : `all ${stale.length}`}
              </button>
            </div>
          </section>
        )}
        {!isTauri() && (
          <p className="muted small">Browser preview: builds aren't saved and stats are sample numbers.</p>
        )}
        {adding || !active ? (
          <AddBuild
            disabled={!store || busy !== ""}
            onAdd={addBuild}
            onCancel={builds.length > 0 ? () => setAdding(false) : undefined}
          />
        ) : (
          <BuildView
            key={active.id}
            build={active}
            versions={versions}
            disabled={busy !== ""}
            onUpdate={addVersion}
            onRecalculate={recalculate}
            onAnalyse={analyse}
            onPassives={passives}
            onUpgrades={upgrades}
            onRareSearch={rareSearch}
            onRename={(name) => run("", async () => (await store!.rename(active.id, name), await refresh(active.id)))}
            onDelete={() => run("", async () => (await store!.remove(active.id), forgetBuildSettings(active.id), await refresh(null)))}
            screen={screen}
            onScreen={showScreen}
            onLeagueInUse={setLeague}
          />
        )}
        {builds.length > 0 && (
          <Screen id="play" shown={adding || !activeGame ? null : screenFor(screen, activeGame)}>
            <RunTracker />
            {builds.some((b) => gameOfSummary(b.latest.summary) === "poe1") && (
              <div className="screen" hidden={activeGame !== "poe1"}>
                <Earnings league={leagues.poe1} />
              </div>
            )}
            {builds.some((b) => gameOfSummary(b.latest.summary) === "poe2") && (
              <div className="screen" hidden={activeGame !== "poe2"}>
                <EarningsPoe2 key={leagues.poe2} league={leagues.poe2} active={!adding && screen === "play" && activeGame === "poe2"} />
              </div>
            )}
          </Screen>
        )}
      </main>
    </div>
  );
}

function AddBuild(props: {
  disabled: boolean;
  onAdd: (code: string, name: string) => void;
  onCancel?: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  return (
    <section className="panel">
      <h2>Add a build</h2>
      <p className="muted">
        In Path of Building: Import/Export Build → Generate → Copy, then paste the code here.
        Both games work: Path of Building for PoE1, and Path of Building for PoE2.
      </p>
      <label htmlFor="code">Path of Building code</label>
      <textarea id="code" rows={5} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} />
      <label htmlFor="name">Name (optional)</label>
      <input
        id="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Main – Reliquarian"
      />
      <div className="actions">
        <button type="button" onClick={() => props.onAdd(code, name)} disabled={props.disabled || !code.trim()}>
          Add build
        </button>
        {props.onCancel && (
          <button type="button" className="secondary" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}
