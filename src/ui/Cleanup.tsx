import { useState } from "react";
import {
  crossFindings,
  freedPoints,
  manaForEverySkill,
  passiveFindings,
  supportFindings,
  type CrossFinding,
  type ManaSkill,
  type PassiveFinding,
  type PassiveVerdict,
  type SupportFinding,
  type SupportVerdict,
} from "../core/cleanup";
import { message } from "./format";
import { cleanupCheck } from "./pob";

const PASSIVE_LABEL: Record<PassiveVerdict, string> = { dead: "Does nothing", mana: "Only mana", mapping: "Mapping choice", requirement: "Keep" };
const PASSIVE_CLASS: Record<PassiveVerdict, string> = { dead: "critical", mana: "warning", mapping: "info", requirement: "fixed" };
const SUPPORT_LABEL: Record<SupportVerdict, string> = { dead: "Does nothing", costly: "Does nothing, costs more", unused: "Not in use", useful: "" };
const MANA_CLASS: Record<ManaSkill["severity"], string> = { ok: "fixed", thin: "warning", cannot: "critical" };

interface Findings {
  passives: PassiveFinding[];
  supports: SupportFinding[];
  cross: CrossFinding[];
  mana: ReturnType<typeof manaForEverySkill>;
}

const round = (x: number) => Math.round(x).toLocaleString("en-US");

/** Build cleanup (design doc §3.1, §3.9, §3.14 item 8). */
export function CleanupPanel(props: { disabled: boolean; xml: () => Promise<string> }) {
  const [found, setFound] = useState<Findings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showUseful, setShowUseful] = useState(false);

  async function run() {
    setBusy(true);
    setError("");
    try {
      // Under the build's own settings: conservative mode would switch off
      // charges and buffs the build really has, and call their passives dead.
      const r = await cleanupCheck(await props.xml(), "configured");
      setFound({ passives: passiveFindings(r), supports: supportFindings(r), cross: crossFindings(r), mana: manaForEverySkill(r) });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const freed = found ? freedPoints(found.passives) : 0;
  const problems = found?.supports.filter((s) => s.verdict !== "useful") ?? [];
  const useful = found?.supports.filter((s) => s.verdict === "useful") ?? [];

  return (
    <section className="panel">
      <h3>Build cleanup</h3>
      <p className="muted small">
        Passives and support gems that do nothing for your build, effects Path of Building leaves out of your main skill, and
        whether every skill can be paid for with the mana left after your auras. Uses your Path of Building settings (charges, buffs). Takes about ten seconds.
      </p>
      <div className="actions">
        <button type="button" className={found ? "secondary" : ""} onClick={run} disabled={props.disabled || busy}>
          {busy ? "Trying each passive and gem…" : found ? "Check again" : "Check my build"}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {found && (
        <>
          <h4>Passives</h4>
          {found.passives.length === 0 ? (
            <p className="small">Every allocated passive changes something.</p>
          ) : (
            <ul className="findings">
              {found.passives.map((p) => (
                <li key={p.name + p.verdict} className={PASSIVE_CLASS[p.verdict]}>
                  <strong>
                    {p.name} ({p.points} {p.points === 1 ? "point" : "points"}): {PASSIVE_LABEL[p.verdict]}
                  </strong>{" "}
                  <span className="small">{p.text}</span>
                </li>
              ))}
            </ul>
          )}
          {freed > 0 && (
            <p className="small">
              Respec: {freed} {freed === 1 ? "point" : "points"} free (as many Orbs of Regret). The Passive advisor ranks where to
              spend them for your goal.
            </p>
          )}

          <h4>Support gems</h4>
          {problems.length === 0 ? (
            <p className="small">Every support gem does something.</p>
          ) : (
            <ul className="findings">
              {problems.map((s) => (
                <li key={s.slot + s.name} className={s.verdict === "unused" ? "info" : "critical"}>
                  <strong>
                    {s.name} ({s.slot}): {SUPPORT_LABEL[s.verdict]}
                  </strong>{" "}
                  <span className="small">{s.text}</span>
                </li>
              ))}
            </ul>
          )}
          {useful.length > 0 && (
            <p className="small">
              <button type="button" className="link" onClick={() => setShowUseful(!showUseful)}>
                {showUseful ? "Hide" : "Show"} what the other {useful.length} support gems do
              </button>
            </p>
          )}
          {showUseful && (
            <ul className="findings">
              {useful.map((s) => (
                <li key={s.slot + s.name} className="fixed">
                  <strong>
                    {s.name} ({s.slot}):
                  </strong>{" "}
                  <span className="small">{s.text}</span>
                </li>
              ))}
            </ul>
          )}

          {found.cross.length > 0 && (
            <>
              <h4>Cheetah adds</h4>
              <ul className="findings">
                {found.cross.map((c) => (
                  <li key={c.text} className="info">
                    <strong>
                      {c.gain > 0 ? `+${Math.round(c.gain)}% main skill damage (${round(c.dps)} DPS)` : "Not working"}
                    </strong>{" "}
                    <span className="small">{c.text}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h4>Mana for every skill</h4>
          <p className="small">
            {round(found.mana.free)} mana free after reservations ({found.mana.reserved.map((x) => `${x.name} ${round(x.mana)}`).join(", ") || "none"}),
            regenerating {found.mana.regen.toFixed(0)} a second.
          </p>
          <ul className="findings">
            {found.mana.skills.map((s) => (
              <li key={s.slot + s.name} className={MANA_CLASS[s.severity]}>
                <strong>{s.name}:</strong> <span className="small">{s.text}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
