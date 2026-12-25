import type { ReactNode } from "react";
import type { Game } from "../core/game";
import type { Income, Snapshot } from "../core/stash";
import { money } from "./account";

const time = (ms: number) => new Date(ms).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Net worth and income from snapshots, and the snapshots themselves, for either game (design doc §3.5). */
export function IncomeFigures(props: {
  game: Game;
  /** What the net worth covers. */
  covers: string;
  /** Oldest first. */
  snapshots: Snapshot[];
  /** The same snapshots with the totals that income is worked out from, when they differ. */
  earned?: Snapshot[];
  income: Income | null;
  divine: number | null;
  onRemove: (id: number) => void;
  /** Shown between the figures and the snapshots. */
  children?: ReactNode;
}) {
  const { snapshots, income: inc } = props;
  const earned = props.earned ?? snapshots;
  const show = (amount: number) => money(amount, props.divine, props.game);
  const last = snapshots[snapshots.length - 1];
  return (
    <>
      <dl className="stat-grid">
        <div className="stat">
          <dt>Net worth ({props.covers})</dt>
          <dd>{show(last.total)}</dd>
        </div>
        {inc && (
          <>
            <div className="stat">
              <dt>Per hour played</dt>
              <dd>{inc.perHour === null ? "Not known yet" : show(inc.perHour)}</dd>
            </div>
            <div className="stat">
              <dt>Since the first snapshot</dt>
              <dd>{show(inc.change)}</dd>
            </div>
            {inc.perMap !== null && (
              <div className="stat">
                <dt>Per map ({inc.maps} this session)</dt>
                <dd>{show(inc.perMap)}</dd>
              </div>
            )}
          </>
        )}
      </dl>
      {props.children}
      <details>
        <summary className="small">Snapshots ({snapshots.length})</summary>
        <table className="scenarios small">
          <tbody>
            {snapshots
              .map((s, i) => (
                <tr key={s.id ?? s.at}>
                  <td>{time(s.at)}</td>
                  <td>{show(s.total)}</td>
                  <td>{i > 0 ? show(earned[i].total - earned[i - 1].total) : ""}</td>
                  <td>
                    {s.id !== undefined && (
                      <button type="button" className="link" onClick={() => props.onRemove(s.id!)}>
                        delete
                      </button>
                    )}
                  </td>
                </tr>
              ))
              .reverse()}
          </tbody>
        </table>
      </details>
    </>
  );
}
