/**
 * The two games the app knows (design doc §3.17). A build's game comes from its
 * Path of Building code, and decides which Path of Building calculates it,
 * which market prices it and which panels apply.
 */
export type Game = "poe1" | "poe2";

/** PoE2's Path of Building names its root element `PathOfBuilding2`. Must match `Game::of_build` in the engine. */
export const gameOf = (xml: string): Game => (xml.includes("<PathOfBuilding2") ? "poe2" : "poe1");

export interface GameInfo {
  label: string;
  /** Passive points from quests, with the campaign done. */
  questPoints: number;
  /** The currency prices are shown in below a divine orb. */
  currency: { unit: string; name: string };
}

export const GAMES: Record<Game, GameInfo> = {
  poe1: { label: "PoE1", questPoints: 23, currency: { unit: "c", name: "chaos" } },
  poe2: { label: "PoE2", questPoints: 24, currency: { unit: " ex", name: "exalted" } },
};
