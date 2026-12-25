import { afterEach, beforeEach, expect, it, vi } from "vitest";
import tabs from "../core/__fixtures__/stash-tabs.json";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../data/db", () => ({ isTauri: () => true }));

import { accountRequestsLeft, stashTabs } from "./account";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("allows requests again once GGG's window has passed, without asking GGG", async () => {
  invoke.mockResolvedValue({ body: JSON.stringify(tabs), rateLimit: "30:60:120", rateLimitState: "28:60:0" });
  expect(accountRequestsLeft()).toBe(Number.POSITIVE_INFINITY);
  await stashTabs("Some League", "Some_Player#1234");
  expect(accountRequestsLeft()).toBe(0);
  vi.advanceTimersByTime(60_000);
  expect(accountRequestsLeft()).toBe(28);
  expect(invoke).toHaveBeenCalledTimes(1);
});
