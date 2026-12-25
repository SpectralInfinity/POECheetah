import type { ReactNode } from "react";
import type { Game } from "../core/game";

export type ScreenId = "overview" | "improve" | "check" | "endgame" | "play";

const SCREENS: { id: ScreenId; label: string; games: Game[] }[] = [
  { id: "overview", label: "Overview", games: ["poe1", "poe2"] },
  { id: "improve", label: "Improve", games: ["poe1", "poe2"] },
  { id: "check", label: "Item check", games: ["poe1", "poe2"] },
  // Every panel on it is built on PoE1's rules (design doc §3.18).
  { id: "endgame", label: "Endgame", games: ["poe1"] },
  { id: "play", label: "Play", games: ["poe1", "poe2"] },
];

/** The screens a build of `game` has (design doc §3.19). */
export const screensFor = (game: Game) => SCREENS.filter((s) => s.games.includes(game));

/** The screen to show for a build of `game` when `chosen` was picked last: the overview when that game lacks it. */
export const screenFor = (chosen: ScreenId, game: Game): ScreenId => (screensFor(game).some((s) => s.id === chosen) ? chosen : "overview");

/** One screen's panels: hidden, not removed, while another is shown. */
export function Screen(props: { id: ScreenId; shown: ScreenId | null; children: ReactNode }) {
  return (
    <div className="screen" hidden={props.id !== props.shown}>
      {props.children}
    </div>
  );
}
