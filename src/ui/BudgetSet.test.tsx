// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UniquePrices } from "../core/market";
import type { UpgradeResult } from "../core/upgrades";
import { BudgetSetFinder, type TrySetsFn } from "./BudgetSet";

afterEach(cleanup);

const before = { CombinedDPS: 1000, TotalEHP: 10_000 };
const trial = (name: string, slot: string, dps: number) => ({
  name, base: "Base", slot, slotName: slot, replaces: "Old", level: 1, stats: { ...before, CombinedDPS: 1000 * (1 + dps) },
});
const result: UpgradeResult = {
  mode: "conservative",
  level: 90,
  before,
  slots: [{ slot: "Belt", slotName: "Belt", links: 0 }, { slot: "Boots", slotName: "Boots", links: 0 }],
  uniques: [trial("Strap", "Belt", 0.2), trial("Treads", "Boots", 0.1)],
  missing: [],
  flasks: [],
};
const market = { prices: new UniquePrices([{ name: "Strap", chaosValue: 150 }, { name: "Treads", chaosValue: 40 }]), divine: 200 };
const trySets: TrySetsFn = async (_mode, sets) =>
  sets.map((s) => ({ stats: { ...before, CombinedDPS: 1000 + s.reduce((n, p) => n + (p.name === "Strap" ? 200 : 100), 0) }, removed: [] }));

const view = (goal: "damage" | "defence", onTrySets = trySets) => (
  <BudgetSetFinder game="poe2" result={result} market={market} league="Test" goal={goal} mode="conservative" disabled={false} onTrySets={onTrySets} />
);
const spend = (amount: string, unit: string) => {
  fireEvent.change(screen.getByLabelText("Amount to spend"), { target: { value: amount } });
  fireEvent.change(screen.getByLabelText("Currency to spend"), { target: { value: unit } });
  fireEvent.click(screen.getByRole("button", { name: "Find the best set" }));
};

describe("best set for a budget", () => {
  it("takes a budget in divines, lists the set in order, and forgets it when the goal changes", async () => {
    const { rerender } = render(view("damage"));
    expect(screen.getByRole("button", { name: "Find the best set" }).hasAttribute("disabled")).toBe(true);
    spend("1", "divine");
    const list = await screen.findByRole("list", { name: "Order to put them on" });
    expect([...list.querySelectorAll("li")].map((li) => li.textContent?.match(/Strap|Treads/)?.[0])).toEqual(["Treads", "Strap"]);
    expect(screen.getByText(/of your 1\.0 div/).textContent).toContain("+30% DPS");
    rerender(view("defence"));
    expect(screen.queryByRole("list", { name: "Order to put them on" })).toBeNull();
  });

  it("says when nothing affordable helps, and shows an error", async () => {
    const { rerender } = render(view("damage"));
    spend("20", "base");
    await screen.findByText(/No unique or set of uniques for 20 ex or less/);
    rerender(view("damage", vi.fn().mockRejectedValue(new Error("Path of Building stopped"))));
    spend("100", "base");
    await screen.findByText("Path of Building stopped");
  });
});
