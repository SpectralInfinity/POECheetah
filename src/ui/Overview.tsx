import { useState } from "react";
import type { Game } from "../core/game";
import { applyChoice, type BuildChoice, type GroupKey } from "../core/compare";
import type { Finding } from "../core/health";
import { patchImpact } from "../core/patch";
import { diffStats, formatStat, headlineStats, type Stats } from "../core/stats";
import { message, when } from "./format";
import { FindingItem, StatChangeList } from "./parts";
import { calculate, skills, type PobResult, type SkillDps } from "./pob";

const fmt = (n: number | undefined) => formatStat("number", n ?? 0);

/** Every skill's own DPS, to choose the main skill the advice ranks by (design doc §3.14). */
export function SkillList(props: { xml: string; tier: string; disabled: boolean; onMain: (key: GroupKey) => void; onReset?: () => void }) {
  const [list, setList] = useState<{ skills: SkillDps[]; fullDps: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      setList(await skills(props.xml));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const shown = (list?.skills ?? []).filter((s) => s.dps > 0 || s.main).sort((a, b) => b.dps - a.dps);
  const main = shown.find((s) => s.main);
  const best = shown[0];
  return (
    <section className="panel">
      <h3>Main skill{props.tier ? ` · ${props.tier}` : ""}</h3>
      <p className="muted small">
        The advice ranks by the main skill's damage. Path of Building calculates auto-cast skills too (Spellslinger,
        Cast on Crit…) at their trigger rate. If your damage comes from another skill than the one saved as main, choose it here.
      </p>
      <div className="actions">
        <button type="button" className={list ? "secondary" : ""} onClick={load} disabled={props.disabled || busy}>
          {busy ? "Calculating each skill…" : list ? "Calculate again" : "Show every skill's damage"}
        </button>
        {props.onReset && (
          <button type="button" className="link" onClick={props.onReset}>
            Use the main skill saved in the code
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
      {list && (
        <>
          {main && best && best !== main && best.dps > main.dps * 1.1 && (
            <p className="warning small">
              {best.name} does more damage ({fmt(best.dps)} DPS) than the main skill {main.name} ({fmt(main.dps)} DPS).
            </p>
          )}
          <table className="scenarios small">
            <tbody>
              {shown.map((s, i) => (
                <tr key={i}>
                  <td>
                    <strong>{s.name}</strong> <span className="muted">{s.slot && s.slot !== "None" ? `${s.slot}: ` : ""}{s.gems.filter(Boolean).join(", ")}</span>
                  </td>
                  <td>{fmt(s.dps)} DPS{s.fullDps ? " · in Full DPS" : ""}</td>
                  <td>
                    {s.main ? (
                      <span className="muted">main</span>
                    ) : (
                      <button type="button" className="link" onClick={() => props.onMain({ slot: s.slot, gems: s.gems })} disabled={props.disabled}>
                        make main
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.fullDps > 0 && <p className="muted small">Full DPS (ticked skills together): {fmt(list.fullDps)}</p>}
        </>
      )}
    </section>
  );
}

interface TierRow {
  tier: string;
  result: PobResult | null;
  error?: string;
}

/** The build tier by tier: how it grows (design doc §3.14). */
export function TierTable(props: { base: string; choice: BuildChoice; tiers: string[]; current: string; disabled: boolean }) {
  const [rows, setRows] = useState<TierRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    const out: TierRow[] = [];
    for (const tier of props.tiers) {
      try {
        out.push({ tier, result: await calculate(applyChoice(props.base, { ...props.choice, tier })) });
      } catch (e) {
        out.push({ tier, result: null, error: message(e) });
      }
      setRows([...out]);
    }
    setBusy(false);
  };
  const level = Number(props.base.match(/<Build\b[^>]*\slevel="(\d+)"/)?.[1] ?? 0);
  return (
    <section className="panel">
      <h3>Tiers</h3>
      <p className="muted small">
        This code holds {props.tiers.length} tiers (trees, gems and gear saved together). Calculated at the code's
        character level ({level}) and gem levels as written, so early tiers can look stronger than they play.
      </p>
      <div className="actions">
        <button type="button" className={rows ? "secondary" : ""} onClick={load} disabled={props.disabled || busy}>
          {busy ? "Calculating tiers…" : rows ? "Calculate again" : "Calculate every tier"}
        </button>
      </div>
      {rows && (
        <table className="scenarios small">
          <thead>
            <tr>
              <th>Tier</th>
              <th>Main skill</th>
              <th>DPS</th>
              <th>Life</th>
              <th>Effective HP</th>
              <th>Phys max hit</th>
              <th>Fire res</th>
              <th>Free mana</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ tier, result, error }) => {
              const s = result?.stats;
              return (
                <tr key={tier} className={tier === props.current ? "active" : ""}>
                  <td>{tier}</td>
                  {s ? (
                    <>
                      <td>{result?.mainSkill ?? ""}</td>
                      <td>
                        {fmt(s.CombinedDPS)}
                        {(s.FullDPS ?? 0) > (s.CombinedDPS ?? 0) + 1 ? ` (full ${fmt(s.FullDPS)})` : ""}
                      </td>
                      <td>{fmt(s.Life)}</td>
                      <td>{fmt(s.TotalEHP)}</td>
                      <td>{fmt(s.PhysicalMaximumHitTaken)}</td>
                      <td>{s.FireResist ?? ""}%</td>
                      <td>{fmt(s.ManaUnreserved)}</td>
                    </>
                  ) : (
                    <td colSpan={7} className="error">
                      {error}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function StatGrid({ stats, game }: { stats: Stats; game: Game }) {
  return (
    <dl className="stat-grid">
      {headlineStats(game).filter((d) => stats[d.key] !== undefined).map((d) => (
        <div key={d.key} className="stat">
          <dt>{d.label}</dt>
          <dd>{formatStat(d.kind, stats[d.key])}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What a Path of Building update (a game patch) changed for this build (design doc §3.10). */
type Calculated = Parameters<typeof patchImpact>[0];

export function PatchImpactPanel(props: { previous: Calculated; current: Calculated }) {
  const p = patchImpact(props.previous, props.current);
  if (!p) return null;
  return (
    <section className="panel">
      <h3>What the update changed</h3>
      <p className="small">{p.text}</p>
      {p.skillChange && (
        <p className="muted small">
          Main skill: {p.skillChange.before ?? "none"} → {p.skillChange.after ?? "none"}.
        </p>
      )}
      <StatChangeList changes={p.changes} />
      <p className="muted small">
        Path of Building {p.to} against {p.from}, same code and settings: the game patch's changes, plus the passive
        tree moving to the new league's for builds saved on the old one.
      </p>
    </section>
  );
}

export function Changes({ before, after, since }: { before: Stats; after: Stats; since: string }) {
  const changes = diffStats(before, after);
  return (
    <section className="panel">
      <h3>Changes since {when(since)}</h3>
      {changes.length === 0 ? (
        <p className="muted">No headline stat changed.</p>
      ) : (
        <StatChangeList changes={changes} />
      )}
    </section>
  );
}

export function Health({ findings }: { findings: Finding[] }) {
  return (
    <section className="panel">
      <h3>Health check</h3>
      {findings.length === 0 ? (
        <p className="muted">No problems found.</p>
      ) : (
        <ul className="findings">
          {findings.map((f) => (
            <FindingItem key={f.id} finding={f} />
          ))}
        </ul>
      )}
    </section>
  );
}
