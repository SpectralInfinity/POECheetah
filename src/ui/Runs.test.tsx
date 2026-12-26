// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const POE1 = "C:\\Games\\Path of Exile\\logs\\Client.txt";
const POE2 = "C:\\Games\\Path of Exile 2\\logs\\Client.txt";
const files = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock("../data/db", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({ WebviewWindow: {} }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: { path: string; from: number | null }) => {
    if (command === "log_candidates") return Object.keys(files);
    const text = files[args.path];
    if (text === undefined) throw new Error(`Could not open ${args.path}`);
    return { text: text.slice(args.from ?? 0), from: args.from ?? 0, to: text.length, size: text.length };
  },
}));

import { RunOverlay } from "./Runs";
import { saveCharacters, saveLogPath } from "./runTracker";

const fixture = (name: string) => readFileSync(`src/core/__fixtures__/${name}`, "utf8");
const overlay = () => document.querySelector(".overlay")!.textContent;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  localStorage.clear();
  for (const f of Object.keys(files)) delete files[f];
  vi.useFakeTimers({ now: new Date("2026-12-20T20:11:02") });
  saveLogPath(POE1);
  saveCharacters({ poe1: "Poison_Rel", poe2: "" });
  files[POE1] = fixture("client-log.txt");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("follows PoE2's story live although PoE1's log was the one chosen", async () => {
  files[POE2] = fixture("client-log-poe2-campaign.txt");
  render(<RunOverlay />);
  await pass(0);
  expect(overlay()).toContain("Infested Barrens 2:00");
  expect(overlay()).toContain("Act 3 · 2 story areas · median 4:30");
  expect(overlay()).toContain("3 deaths · level 33");

  files[POE2] += "2026/12/20 20:11:03 1 2 [INFO Client 5240] : Story_Exile has been slain.\n";
  await pass(2000);
  expect(overlay()).toContain("4 deaths");
});

it("switches when the other game starts, and says whose log is quiet until then", async () => {
  render(<RunOverlay />);
  await pass(0);
  expect(overlay()).toContain("No new lines from PoE1 since");
  files[POE2] = "";
  cleanup();
  render(<RunOverlay />);
  await pass(0);
  expect(overlay()).toContain("PoE1");
  files[POE2] = fixture("client-log-poe2-campaign.txt");
  await pass(10_000);
  expect(overlay()).toContain("Infested Barrens");
  expect(screen.queryByText(/No new lines/)).toBeNull();
});
