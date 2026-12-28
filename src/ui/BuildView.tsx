import { useEffect, useMemo, useState, type ReactNode } from "react";
import { decodeBuildCode, encodeBuildCode, gameOfSummary } from "../core/buildCode";
import { GAMES, type Game } from "../core/game";
import { activeTier, applyChoice, listTiers, type BuildChoice } from "../core/compare";
import type { Analysis } from "../core/analysis";
import { checkBuild } from "../core/health";
import { GOALS, modeFor, type Goal, type Mode } from "../core/goals";
import type { PassiveResult } from "../core/passives";
import type { UpgradeResult } from "../core/upgrades";
import { formatStat } from "../core/stats";
import type { BuildVersion, SavedBuild } from "../data/builds";
import { describeBuild, message, MODE_TEXT, when } from "./format";
import { loadLeagues, savedLeague, saveLeague, saveLeagueInUse } from "./market";
import { audit, calculate, cleanupCheck, itemSets, type PobResult } from "./pob";
import { saveChoice, savedChoice } from "./choice";
import { AtlasPanel } from "./Atlas";
import { BuildAudit } from "./Audit";
import { CleanupPanel } from "./Cleanup";
import { CompareBuilds } from "./Compare";
import { DeepAnalysis } from "./DeepAnalysis";
import { FatesPanel } from "./Fates";
import { ItemCheckPanel } from "./ItemCheck";
import { MercenaryPanel } from "./Mercenary";
import { MetaComparison } from "./Meta";
import { Changes, Health, PatchImpactPanel, SkillList, StatGrid, TierTable } from "./Overview";
import { NextStepsPanel } from "./NextSteps";
import { useOnce } from "./once";
import { NextPassives } from "./Passives";
import { ReadinessPanel } from "./Readiness";
import { Screen, screenFor, screensFor, type ScreenId } from "./screens";
import { TreeChangesPanel } from "./TreeChanges";
import { saveCountAssumptions, saveGoal, savedCountAssumptions, savedGoal } from "./settings";
import { ItemUpgrades, type RareSearchFn } from "./Upgrades";
import { WickermanPanel } from "./Wickerman";

export interface UpdateResult {
  saved: boolean;
  /** A problem to show, or empty. */
  text: string;
}

/**
 * A build's screens under one bar with the settings they all share. Every
 * screen stays mounted and the others are hidden, so results, pasted text and
 * the clipboard watch survive moving between them.
 */
export function BuildView(props: {
  build: SavedBuild;
  versions: BuildVersion[];
  disabled: boolean;
  onUpdate: (code: string) => Promise<UpdateResult>;
  onRecalculate: (v: BuildVersion) => void;
  onAnalyse: (xml: string, mode: Mode) => Promise<Analysis>;
  onPassives: (xml: string, mode: Mode) => Promise<PassiveResult>;
  onUpgrades: (xml: string, mode: Mode, uniques: string[]) => Promise<UpgradeResult>;
  onRareSearch: (xml: string, ...rest: Parameters<RareSearchFn>) => ReturnType<RareSearchFn>;
  onRename: (name: string) => void;
  onDelete: () => void;
  screen: ScreenId;
  onScreen: (s: ScreenId) => void;
  /** The league in use for the build's game, for the earnings (which outlive the build shown). */
  onLeagueInUse: (game: Game, league: string) => void;
}) {
  const { build, versions, onLeagueInUse } = props;
  const latest = versions[0] ?? build.latest;
  const game = gameOfSummary(latest.summary);
  const previous = versions.slice(1).find((v) => v.stats);
  const [code, setCode] = useState("");
  const [updateText, setUpdateText] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(build.name);
  const [goal, setGoal] = useState<Goal>(savedGoal);
  const [countAssumptions, setCountAssumptions] = useState(savedCountAssumptions);
  const [league, setLeague] = useState(savedLeague(game) ?? "");
  const [leagues, setLeagues] = useState<string[]>([]);
  const mode = modeFor(goal, countAssumptions);

  // The tier and main skill every screen calculates (design doc §3.14).
  const [choice, setChoiceState] = useState<BuildChoice>(() => savedChoice(build.id));
  const setChoice = (c: BuildChoice) => {
    setChoiceState(c);
    saveChoice(build.id, c);
  };
  const [base, setBase] = useState<string | null>(null);
  useEffect(() => {
    decodeBuildCode(latest.code).then(setBase, () => setBase(null));
  }, [latest.code]);
  const tiers = useMemo(() => (base ? listTiers(base) : []), [base]);
  const tierTitle = base ? (tiers.find((t) => t.title === choice.tier) ?? activeTier(base, tiers)).title : "";
  const xml = useMemo(() => (base ? applyChoice(base, choice) : null), [base, choice]);
  const [buildCode, setBuildCode] = useState(latest.code);
  useEffect(() => {
    if (xml) encodeBuildCode(xml).then(setBuildCode, () => setBuildCode(latest.code));
  }, [xml, latest.code]);
  const custom = Boolean(choice.tier) || Boolean(choice.main?.[tierTitle]);
  const [chosen, setChosen] = useState<PobResult | null>(null);
  const [chosenError, setChosenError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setChosen(null);
    setChosenError("");
    if (!xml || !custom) return;
    let current = true;
    calculate(xml).then(
      (r) => current && setChosen(r),
      (e) => current && setChosenError(message(e)),
    );
    return () => {
      current = false;
    };
  }, [xml, custom, attempt]);
  const stats = custom ? chosen?.stats ?? null : latest.stats;
  const mainSkill = custom ? chosen?.mainSkill ?? null : latest.mainSkill;
  /** Panels built on PoE1's rules or leagues (design doc §3.18). */
  const poe1 = Boolean(stats) && game === "poe1";
  const variant = `${latest.id}-${tierTitle}-${JSON.stringify(choice.main?.[tierTitle] ?? null)}`;
  const run = <T,>(fn: (xml: string) => Promise<T>) => async () => fn(xml ?? applyChoice(await decodeBuildCode(latest.code)));

  // Shared by the "What should I do next?" list and the panels it draws on, so neither calculates again what the other has.
  const once = useOnce();
  const onPassives = (m: Mode) => run((x) => once(["passives", m, x], () => props.onPassives(x, m)))();
  const onUpgrades = (m: Mode, names: string[]) => run((x) => once(["upgrades", m, x, ...names], () => props.onUpgrades(x, m, names)))();
  const onAnalyse = (m: Mode) => run((x) => once(["analyse", m, x], () => props.onAnalyse(x, m)))();
  // Under the build's own settings: conservative mode would switch off
  // charges and buffs the build really has, and call their passives dead.
  const onCleanup = run((x) => once(["cleanup", x], () => cleanupCheck(x, "configured")));

  useEffect(() => {
    loadLeagues(game)
      .then(({ current, all }) => {
        setLeagues(all);
        setLeague((l) => (l && all.includes(l) ? l : (current ?? all[0] ?? l)));
      })
      .catch(() => setLeagues([]));
  }, [game]);
  useEffect(() => {
    if (!league) return;
    saveLeagueInUse(league);
    onLeagueInUse(game, league);
  }, [league, game, onLeagueInUse]);
  const shown = screenFor(props.screen, game);

  return (
    <>
      <div className="build-bar">
        <nav aria-label="Build screens">
          {screensFor(game).map((s) => (
            <button key={s.id} type="button" className="tab" aria-current={s.id === shown ? "page" : undefined} onClick={() => props.onScreen(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>
        <AdviceSettings
          goal={goal}
          onGoal={(g) => {
            setGoal(g);
            saveGoal(g);
          }}
          countAssumptions={countAssumptions}
          onCountAssumptions={(on) => {
            setCountAssumptions(on);
            saveCountAssumptions(on);
          }}
          league={league}
          leagues={leagues}
          onLeague={(l) => {
            setLeague(l);
            saveLeague(l, game);
          }}
        >
          {tiers.length > 1 && (
            <label title="Every screen calculates this tier">
              Tier{" "}
              <select
                value={tierTitle}
                onChange={(e) => setChoice({ ...choice, tier: e.target.value === activeTier(base!, tiers).title ? undefined : e.target.value })}
              >
                {tiers.map((t) => (
                  <option key={t.title} value={t.title}>
                    {t.title}
                    {base && t.title === activeTier(base, tiers).title ? " (as saved)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </AdviceSettings>
      </div>

      {custom && !chosen && !chosenError && <p className="muted small">Calculating {tierTitle}…</p>}
      {chosenError && (
        <p className="error">
          Path of Building couldn't calculate {tierTitle || "this choice"}: {chosenError}{" "}
          <button type="button" className="link" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {!stats && !custom && (
        <p>
          No stats yet.{" "}
          <button type="button" className="link" onClick={() => props.onRecalculate(latest)} disabled={props.disabled}>
            Calculate with Path of Building
          </button>
        </p>
      )}

      <Screen id="overview" shown={shown}>
        <section className="panel">
          <div className="title-row">
            {renaming ? (
              <>
                <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Build name" />
                <button
                  type="button"
                  onClick={() => {
                    if (name.trim()) props.onRename(name.trim());
                    setRenaming(false);
                  }}
                >
                  Save
                </button>
              </>
            ) : (
              <>
                <h2>{build.name}</h2>
                <button type="button" className="link" onClick={() => setRenaming(true)}>
                  Rename
                </button>
                <button
                  type="button"
                  className="link"
                  onClick={() => props.onRecalculate(latest)}
                  disabled={props.disabled}
                  title="Calculate again with the bundled Path of Building"
                >
                  Recalculate
                </button>
              </>
            )}
          </div>
          <p className="muted">
            {GAMES[game].label} · {describeBuild(latest.summary)}
            {mainSkill && ` · ${mainSkill}`} · updated {when(latest.addedAt)}
          </p>
          {stats?.MinionDamage === 1 && (
            <p className="muted small">
              Combined DPS is your minions': {formatStat("number", stats.MinionDPS ?? 0)} each ×{" "}
              {stats.MinionCount ?? 1} at once (Path of Building's active minion limit). The advice ranks by it.
            </p>
          )}
          {stats ? (
            <>
              <StatGrid stats={stats} game={game} />
              {(stats.FullDPS ?? 0) > 0 && Math.abs((stats.FullDPS ?? 0) - (stats.CombinedDPS ?? 0)) > 1 && (
                <p className="muted small">
                  Full DPS (the skills ticked "Include in Full DPS" in Path of Building, together): {formatStat("number", stats.FullDPS ?? 0)}. The advice ranks
                  by the main skill's DPS; choose the main skill below.
                </p>
              )}
            </>
          ) : null}
        </section>

        {stats && (
          <NextStepsPanel
            key={`n${variant}`}
            game={game}
            goal={goal}
            mode={mode}
            league={league}
            level={latest.summary.level}
            stats={stats}
            mainSkill={mainSkill}
            disabled={props.disabled}
            onPassives={onPassives}
            onUpgrades={onUpgrades}
            onAnalyse={onAnalyse}
            onCleanup={onCleanup}
            onScreen={props.onScreen}
          />
        )}

        {latest.stats && latest.previous && !custom && (
          <PatchImpactPanel
            previous={latest.previous}
            current={{ stats: latest.stats, mainSkill: latest.mainSkill, pobVersion: latest.pobVersion }}
          />
        )}

        {game === "poe2" && xml && <TreeChangesPanel xml={xml} />}

        {latest.stats && previous?.stats && !custom && <Changes before={previous.stats} after={latest.stats} since={previous.addedAt} />}

        {stats && <Health findings={checkBuild(stats, latest.summary.level, game)} />}

        {stats && xml && (
          <SkillList
            key={`s${variant}`}
            xml={xml}
            tier={tierTitle}
            disabled={props.disabled}
            onMain={(key) => setChoice({ ...choice, main: { ...choice.main, [tierTitle]: key } })}
            onReset={choice.main?.[tierTitle] ? () => setChoice({ ...choice, main: { ...choice.main, [tierTitle]: undefined! } }) : undefined}
          />
        )}

        {stats && base && tiers.length > 1 && <TierTable key={`t${latest.id}`} base={base} choice={choice} tiers={tiers.map((t) => t.title)} current={tierTitle} disabled={props.disabled} />}

        <section className="panel">
          <h3>Update this build</h3>
          <p className="muted small">Paste a newer code for the same character to see what changed.</p>
          <textarea rows={3} value={code} onChange={(e) => (setCode(e.target.value), setUpdateText(""))} spellCheck={false} aria-label="Newer Path of Building code" />
          <div className="actions">
            <button
              type="button"
              disabled={props.disabled || !code.trim()}
              onClick={async () => {
                setUpdateText("");
                const { saved, text } = await props.onUpdate(code);
                if (saved) setCode("");
                setUpdateText(text);
              }}
            >
              Save new version
            </button>
          </div>
          {updateText && <p className="error">{updateText}</p>}
        </section>

        <section className="panel">
          <h3>Versions</h3>
          <ul className="versions">
            {versions.map((v) => (
              <li key={v.id}>
                {when(v.addedAt)} · level {v.summary.level}
                {v.stats?.CombinedDPS !== undefined && ` · ${formatStat("number", v.stats.CombinedDPS)} DPS`}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="link danger"
            onClick={() => {
              if (window.confirm(`Delete "${build.name}" and all its versions?`)) props.onDelete();
            }}
          >
            Delete build
          </button>
        </section>

        {game === "poe2" && (
          <section className="panel">
            <h3>Not for PoE2 yet</h3>
            <p className="muted small">
              These panels are built on PoE1's rules, so they only show for PoE1 builds: endgame readiness, build cleanup,
              build audit, Atlas plans, ladder comparison, and the 3.30 league panels.
            </p>
          </section>
        )}
      </Screen>

      <Screen id="improve" shown={shown}>
        {stats && (
          <p className="muted small">
            Ranked by {GOALS.find((g) => g.id === goal)?.hint}, calculated {MODE_TEXT[mode]}. Change the goal, assumptions
            and league at the top.
          </p>
        )}

        {stats && (
          <NextPassives
            key={`p${variant}`}
            build={build.name}
            game={game}
            mainSkill={mainSkill}
            goal={goal}
            mode={mode}
            disabled={props.disabled}
            onRun={onPassives}
          />
        )}

        {stats && (
          <ItemUpgrades
            key={`u${variant}`}
            game={game}
            goal={goal}
            mode={mode}
            league={league}
            disabled={props.disabled}
            onRun={onUpgrades}
            onTrySets={(m, sets) => run((x) => itemSets(x, m, sets))()}
            onRareSearch={(m, slot, weights) => run((x) => props.onRareSearch(x, m, slot, weights))()}
          />
        )}

        {stats && (
          <DeepAnalysis key={`a${variant}`} game={game} mode={mode} league={league} disabled={props.disabled} onRun={onAnalyse} />
        )}

        {poe1 && <CleanupPanel key={`cl${variant}`} disabled={props.disabled} onRun={onCleanup} />}

        {poe1 && (
          <BuildAudit
            key={`b${variant}`}
            goal={goal}
            disabled={props.disabled}
            onRun={run(audit)}
          />
        )}

        {poe1 && (
          <MetaComparison
            key={`m${variant}`}
            code={buildCode}
            skill={mainSkill}
            ascendancy={latest.summary.ascendancy}
            goal={goal}
            mode={mode}
            league={league}
            disabled={props.disabled}
          />
        )}

        {stats && (
          <CompareBuilds
            key={`c${variant}`}
            game={game}
            code={buildCode}
            goal={goal}
            mode={mode}
            league={league}
            disabled={props.disabled}
          />
        )}
      </Screen>

      <Screen id="check" shown={shown}>
        {/* Stays while a chosen tier calculates, so its item text and clipboard watch aren't lost. */}
        {(stats || custom) && (
          <ItemCheckPanel
            disabled={props.disabled}
            ctx={{ buildId: build.id, buildName: build.name, game, code: latest.code, variant, level: latest.summary.level, goal, mode, league }}
          />
        )}
      </Screen>

      <Screen id="endgame" shown={shown}>
        {poe1 && <ReadinessPanel key={`e${variant}`} disabled={props.disabled} xml={run((x) => Promise.resolve(x))} />}

        {poe1 && <AtlasPanel key={`at${variant}`} disabled={props.disabled} xml={run((x) => Promise.resolve(x))} />}

        {poe1 && <FatesPanel key={`f${variant}`} mode={mode} disabled={props.disabled} xml={run((x) => Promise.resolve(x))} />}

        {poe1 && (
          <WickermanPanel key={`w${variant}`} buildId={build.id} code={buildCode} goal={goal} mode={mode} disabled={props.disabled} />
        )}

        {poe1 && <MercenaryPanel key={`r${variant}`} disabled={props.disabled} xml={run((x) => Promise.resolve(x))} />}
      </Screen>
    </>
  );
}

/** Goal, assumptions switch and league, in the bar every screen keeps in view; `children` add to it. */
function AdviceSettings(props: {
  goal: Goal;
  onGoal: (g: Goal) => void;
  countAssumptions: boolean;
  onCountAssumptions: (on: boolean) => void;
  league: string;
  leagues: string[];
  onLeague: (l: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="settings-row small">
      <label title={GOALS.find((g) => g.id === props.goal)?.hint}>
        Goal{" "}
        <select value={props.goal} onChange={(e) => props.onGoal(e.target.value as Goal)}>
          {GOALS.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        League{" "}
        {props.leagues.length > 0 ? (
          <select value={props.league} onChange={(e) => props.onLeague(e.target.value)}>
            {props.leagues.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        ) : (
          <input value={props.league} onChange={(e) => props.onLeague(e.target.value)} placeholder="Name (list unavailable)" />
        )}
      </label>
      {props.children}
      <label title={'The "When In Combat" and "For Effective DPS" boxes ticked in Path of Building. Bossing never counts them.'}>
        <input
          type="checkbox"
          checked={props.countAssumptions}
          disabled={props.goal === "bossing"}
          onChange={(e) => props.onCountAssumptions(e.target.checked)}
        />{" "}
        Count situational assumptions
      </label>
    </div>
  );
}
