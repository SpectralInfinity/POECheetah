// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeBuildCode } from "../core/buildCode";
import type { PobResult } from "./pob";

// The browser preview (in-memory builds) with an engine whose DPS depends on the active tree:
// 1,000,000 on the saved tier, 250,000 on the other one.
const engine = vi.hoisted(() => ({ calculate: vi.fn(), tryItem: vi.fn() }));
vi.mock("./pob", async (original) => ({ ...(await original<typeof import("./pob")>()), ...engine }));

import { App } from "./App";
import { choiceKey, wickermanKey } from "./buildSettings";
import { leagueInUse, savedLeague } from "./market";

const build = (level = 90) => `<PathOfBuilding>
<Build level="${level}" className="Witch" ascendClassName="Elementalist" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec title="Endgame" nodes="1,2,3"/><Spec title="Leveling" nodes="1"/></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill slot="Helmet"><Gem nameSpec="Fireball" level="20"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><ItemSet id="1"/></Items>
</PathOfBuilding>`;
const RING = "Item Class: Rings\nRarity: Rare\nMade-up Loop\nRuby Ring\n--------\nItem Level: 80\n";

const dpsOf = (xml: string) => (xml.includes('activeSpec="2"') ? 250_000 : 1_000_000);
const result = (xml: string): PobResult => ({
  stats: { CombinedDPS: dpsOf(xml), TotalEHP: 50_000, Life: 5000 },
  mainSkill: "Fireball",
  messages: [],
  pobVersion: "preview",
});
const trial = (xml: string) => {
  const before = result(xml).stats;
  return { item: "Made-up Loop", requiredLevel: 1, before, slots: [{ slot: "Ring 1", replaces: null, stats: { ...before, CombinedDPS: before.CombinedDPS * (dpsOf(xml) === 250_000 ? 1.4 : 1.1) } }] };
};

beforeEach(() => {
  localStorage.clear();
  engine.calculate.mockReset().mockImplementation(async (xml: string) => result(xml));
  engine.tryItem.mockReset().mockImplementation(async (xml: string) => trial(xml));
  vi.stubGlobal("confirm", () => true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const updateBox = () => screen.getByLabelText("Newer Path of Building code") as HTMLTextAreaElement;
const itemPanel = () => within(screen.getByRole("heading", { name: "Item check" }).closest("section")!);
const versions = () => within(screen.getByRole("heading", { name: "Versions" }).closest("section")!);

const toPoe2 = (xml: string) => xml.replace("<PathOfBuilding>", "<PathOfBuilding2>").replace("</PathOfBuilding>", "</PathOfBuilding2>");

/** Opens the app and adds a build. */
async function addBuild(name = "Mine", xml = build()) {
  await waitFor(() => screen.getByLabelText("Path of Building code"));
  type("Path of Building code", await encodeBuildCode(xml));
  type("Name (optional)", name);
  await waitFor(() => expect(button("Add build").disabled).toBe(false));
  fireEvent.click(button("Add build"));
  await screen.findByRole("heading", { name });
  await screen.findByLabelText("Tier");
}
const chooseTier = (tier: string) => type("Tier", tier);

describe("Recalculate", () => {
  it("keeps the build's saved stats those of its code when another tier is chosen", async () => {
    render(<App />);
    await addBuild();
    chooseTier("Leveling");
    await waitFor(() => expect(engine.calculate).toHaveBeenCalledTimes(2));
    await waitFor(() => screen.getByRole("heading", { name: /^Next passives/ }));
    fireEvent.click(button("Recalculate"));
    await waitFor(() => expect(engine.calculate).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(button("Recalculate").disabled).toBe(false));
    expect(engine.calculate.mock.lastCall![0]).toContain('activeSpec="1"');
    expect(versions().getByRole("listitem").textContent).toMatch(/1,000,000 DPS|1\.0+M DPS/);
  });
});

describe("a deleted build", () => {
  it("leaves no tier or Wickerman parts behind for the next build with its id", async () => {
    // Left over from an earlier version of the app, on the id the store gives out first.
    localStorage.setItem(choiceKey(1), JSON.stringify({ tier: "Leveling" }));
    localStorage.setItem(wickermanKey(1), "{}");
    render(<App />);
    await addBuild();
    expect((screen.getByLabelText("Tier") as HTMLSelectElement).value).toBe("Endgame");
    expect(localStorage.getItem(wickermanKey(1))).toBeNull();

    chooseTier("Leveling");
    localStorage.setItem(wickermanKey(1), "{}");
    expect(localStorage.getItem(choiceKey(1))).not.toBeNull();
    fireEvent.click(button("Delete build"));
    await screen.findByRole("heading", { name: "Add a build" });
    expect(localStorage.getItem(choiceKey(1))).toBeNull();
    expect(localStorage.getItem(wickermanKey(1))).toBeNull();
  });
});

describe("item check", () => {
  it("keeps its text and checks again when the tier changes", async () => {
    render(<App />);
    await addBuild();
    type("Item text", RING);
    fireEvent.click(itemPanel().getByRole("checkbox"));
    fireEvent.click(itemPanel().getByRole("button", { name: "Check" }));
    await itemPanel().findByText(/Upgrade for .*\+10% DPS/);

    let finish = () => {};
    engine.calculate.mockImplementationOnce((xml: string) => new Promise((ok) => (finish = () => ok(result(xml)))));
    chooseTier("Leveling");
    await screen.findByText("Calculating Leveling…");
    expect((screen.getByLabelText("Item text") as HTMLTextAreaElement).value).toBe(RING);
    expect((itemPanel().getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    await itemPanel().findByText(/Upgrade for .*\+40% DPS/);
    finish();
    await waitFor(() => expect(screen.queryByText("Calculating Leveling…")).toBeNull());
    expect((screen.getByLabelText("Item text") as HTMLTextAreaElement).value).toBe(RING);

    chooseTier("Endgame");
    await itemPanel().findByText(/Upgrade for .*\+10% DPS/);
  });

  it("doesn't leave the last item's answer under an error", async () => {
    render(<App />);
    await addBuild();
    type("Item text", RING);
    fireEvent.click(itemPanel().getByRole("button", { name: "Check" }));
    await itemPanel().findByText(/Upgrade for/);
    engine.tryItem.mockRejectedValueOnce(new Error("couldn't read that item"));
    type("Item text", "not an item");
    fireEvent.click(itemPanel().getByRole("button", { name: "Check" }));
    await itemPanel().findByText("couldn't read that item");
    expect(itemPanel().queryByText(/Upgrade for/)).toBeNull();
  });
});

describe("the league", () => {
  it("is shared with the item check pop-out even when the player never chose one", async () => {
    render(<App />);
    await addBuild();
    await waitFor(() => expect(leagueInUse()).toBeTruthy());
    expect(leagueInUse()).toBe((screen.getByLabelText(/league/i) as HTMLSelectElement).value);
    expect(savedLeague()).toBeNull();
  });
});

describe("a tier Path of Building can't calculate", () => {
  it("shows the error and tries again", async () => {
    render(<App />);
    await addBuild();
    engine.calculate.mockRejectedValueOnce(new Error("engine stopped"));
    chooseTier("Leveling");
    await screen.findByText(/couldn't calculate Leveling: engine stopped/);
    expect(screen.queryByText("Calculating Leveling…")).toBeNull();
    fireEvent.click(button("Try again"));
    await screen.findByRole("heading", { name: /^Next passives/ });
    expect(screen.queryByText(/engine stopped/)).toBeNull();
  });

  it("ignores an answer for a tier no longer chosen", async () => {
    render(<App />);
    await addBuild();
    let fail = () => {};
    engine.calculate.mockImplementationOnce(() => new Promise((_, no) => (fail = () => no(new Error("too late")))));
    chooseTier("Leveling");
    await screen.findByText("Calculating Leveling…");
    chooseTier("Endgame");
    fail();
    await screen.findByRole("heading", { name: /^Next passives/ });
    expect(screen.queryByText(/too late/)).toBeNull();
  });
});

describe("Save new version", () => {
  it("keeps a code it couldn't save and says why next to the button", async () => {
    render(<App />);
    await addBuild();
    const save = () => fireEvent.click(button("Save new version"));
    const panel = within(updateBox().closest("section")!);

    fireEvent.change(updateBox(), { target: { value: "not a code" } });
    save();
    await waitFor(() => expect(panel.getByText(/./, { selector: ".error" })).toBeTruthy());
    expect(updateBox().value).toBe("not a code");

    const same = await encodeBuildCode(build());
    fireEvent.change(updateBox(), { target: { value: same } });
    expect(panel.queryByText(/./, { selector: ".error" })).toBeNull();
    save();
    await panel.findByText("That's the same code as the latest version.");
    expect(updateBox().value).toBe(same);

    fireEvent.change(updateBox(), { target: { value: await encodeBuildCode(build(91)) } });
    save();
    await waitFor(() => expect(updateBox().value).toBe(""));
    expect(versions().getAllByRole("listitem")).toHaveLength(2);
    expect(panel.queryByText(/./, { selector: ".error" })).toBeNull();
  });
});

describe("a PoE2 build", () => {
  const panel = (name: string | RegExp) => screen.queryByRole("heading", { name });

  it("shows the panels that work for PoE2 and leaves PoE1's out", async () => {
    render(<App />);
    await addBuild("Trapper", toPoe2(build()));
    await waitFor(() => expect(panel(/^Next passives/)).not.toBeNull());
    expect(panel("Honest DPS, bosses and gems")).not.toBeNull();
    expect(panel("Not for PoE2 yet")).not.toBeNull();
    expect(panel(/Wickerman|Mercenar|Atlas|Fates/)).toBeNull();
    expect(screen.queryAllByText("Spell suppression")).toEqual([]);
  });

  it("keeps the PoE1 panels on a PoE1 build", async () => {
    render(<App />);
    await addBuild();
    await waitFor(() => expect(panel("Honest DPS, bosses, gems and pantheon")).not.toBeNull());
    expect(panel("Not for PoE2 yet")).toBeNull();
    expect(panel(/Atlas/)).not.toBeNull();
  });

  it("isn't updated with a PoE1 build's code", async () => {
    render(<App />);
    await addBuild("Trapper", toPoe2(build()));
    fireEvent.change(updateBox(), { target: { value: await encodeBuildCode(build(95)) } });
    fireEvent.click(within(updateBox().closest("section")!).getByRole("button"));
    await screen.findByText("That's a PoE1 build, and this one is for PoE2. Add it as a build of its own.");
    expect(versions().getAllByRole("listitem")).toHaveLength(1);
  });
});
