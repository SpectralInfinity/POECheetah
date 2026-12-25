// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MapSearchBox } from "./MapSearch";

const NO_REGEN = "Players cannot Regenerate Life, Mana or Energy Shield";
const base = { NetLifeRegen: 900, TotalBuildDegen: 400, TotalEHP: 50_000 };
vi.mock("./pob", () => ({
  mapModsCheck: async () => ({ base, mods: [{ key: "of Stasis", lines: [NO_REGEN], stats: { ...base, NetLifeRegen: -400 } }] }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const text = () => (screen.getByLabelText("Search text") as HTMLInputElement).value;
const box = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;

it("ticks the dangerous mods, follows the player's own ticks and copies the text", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<MapSearchBox disabled={false} xml={async () => "<PathOfBuilding/>"} />);
  fireEvent.click(screen.getByRole("button", { name: "Find the mods to avoid" }));
  await screen.findByLabelText("Search text");
  expect(box(/^Players cannot Regenerate/).checked).toBe(true);
  expect(box(/Drowning Orbs/).checked).toBe(false);
  const first = text();

  fireEvent.click(box(/Drowning Orbs/));
  expect(text()).not.toBe(first);
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  await screen.findByRole("button", { name: "Copied" });
  expect(writeText).toHaveBeenCalledWith(text());

  fireEvent.click(box(/Drowning Orbs/));
  fireEvent.click(box(/^Players cannot Regenerate/));
  expect(screen.queryByLabelText("Search text")).toBeNull();
});
