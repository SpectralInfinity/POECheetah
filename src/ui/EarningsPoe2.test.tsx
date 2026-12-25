// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const clip = vi.hoisted(() => ({ text: null as string | null }));
vi.mock("./clipboard", () => ({ readClipboard: async () => clip.text }));

import { EarningsPoe2 } from "./EarningsPoe2";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const stack = (name: string, n: number) => `Item Class: Stackable Currency\nRarity: Currency\n${name}\n--------\nStack Size: ${n}/5000\n`;

it("counts copied currency, prices it in exalted orbs and shows what a later snapshot earned", async () => {
  clip.text = stack("Exalted Orb", 40);
  const view = render(<EarningsPoe2 league="Standard" active />);
  fireEvent.click(screen.getByLabelText(/Count what I copy/));
  await screen.findByText("Counted 40× Exalted Orb.");
  await screen.findByText("40 ex");
  fireEvent.click(screen.getByRole("button", { name: "Save snapshot" }));
  expect(await screen.findByText("Net worth (your list)")).not.toBeNull();

  clip.text = stack("Exalted Orb", 65);
  await screen.findByText("Counted 65× Exalted Orb.", undefined, { timeout: 3000 });
  // Typed in for the first time: worth something, but not earned.
  fireEvent.change(screen.getByLabelText("Item to count"), { target: { value: "Divine Orb" } });
  fireEvent.change(screen.getByLabelText("How many"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Set count" }));
  fireEvent.click(screen.getByRole("button", { name: "Save snapshot" }));
  const since = await screen.findByText("Since the first snapshot");
  expect(within(since.parentElement!).getByText("25 ex")).not.toBeNull();

  // The list is still there next time, per league.
  view.unmount();
  render(<EarningsPoe2 league="Standard" active={false} />);
  expect(screen.getByText("Divine Orb")).not.toBeNull();
  cleanup();
  render(<EarningsPoe2 league="Hardcore" active={false} />);
  await waitFor(() => expect(screen.queryByText("Divine Orb")).toBeNull());
});
