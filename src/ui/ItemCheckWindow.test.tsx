// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { encodeBuildCode } from "../core/buildCode";
import { UniquePrices } from "../core/market";

const mocks = vi.hoisted(() => ({ tryItem: vi.fn(), loadUniqueMarket: vi.fn(), store: { activeId: vi.fn(), list: vi.fn() } }));
vi.mock("../data/db", () => ({ isTauri: () => true, openDb: async () => ({}) }));
vi.mock("../data/builds", () => ({ sqlBuildStore: () => mocks.store }));
vi.mock("./clipboard", () => ({ openItemCheckWindow: vi.fn(), readClipboard: async () => "Item Class: Rings\nRarity: Unique\nMade-up Loop\nRuby Ring\n--------\nItem Level: 80\n" }));
vi.mock("./pob", () => ({ tryItem: mocks.tryItem }));
vi.mock("./market", async (original) => ({ ...(await original<typeof import("./market")>()), loadUniqueMarket: mocks.loadUniqueMarket }));

import { saveChoice } from "./choice";
import { choiceKey } from "./buildSettings";
import { ItemCheckWindow } from "./ItemCheck";
import { LEAGUE_IN_USE_KEY, saveLeagueInUse } from "./market";

afterEach(cleanup);

const xml = `<PathOfBuilding><Build level="90" className="Witch"/><Tree activeSpec="1"><Spec title="Endgame" nodes="1,2"/><Spec title="Leveling" nodes="1"/></Tree></PathOfBuilding>`;
/** What another window's change to localStorage looks like here. */
const changed = (key: string) => window.dispatchEvent(new StorageEvent("storage", { key }));

it("prices in the main window's league, and checks again when its league or tier changes", async () => {
  const stats = { CombinedDPS: 1000, TotalEHP: 1000 };
  mocks.tryItem.mockResolvedValue({ item: "Made-up Loop", requiredLevel: 1, before: stats, slots: [{ slot: "Ring 1", replaces: null, stats: { ...stats, CombinedDPS: 1100 } }] });
  mocks.loadUniqueMarket.mockImplementation(async (league: string) => ({
    prices: new UniquePrices([{ name: "Made-up Loop", baseType: "Ruby Ring", chaosValue: league === "First" ? 30 : 70, listingCount: 100 }]),
    divine: null,
  }));
  mocks.store.activeId.mockResolvedValue(7);
  mocks.store.list.mockResolvedValue([{ id: 7, name: "Mine", latest: { code: await encodeBuildCode(xml), summary: { level: 90 } } }]);
  saveLeagueInUse("First");

  render(<ItemCheckWindow />);
  await screen.findByText(/Worth ~30c/);

  saveLeagueInUse("Second");
  changed(LEAGUE_IN_USE_KEY);
  await screen.findByText(/Worth ~70c/);

  const checks = mocks.tryItem.mock.calls.length;
  changed(choiceKey(8)); // another build's
  saveChoice(7, { tier: "Leveling" });
  changed(choiceKey(7));
  await waitFor(() => expect(mocks.tryItem).toHaveBeenCalledTimes(checks + 1));
  expect(mocks.tryItem.mock.lastCall![0]).toContain('activeSpec="2"');
});
