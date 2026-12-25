import { describe, expect, it } from "vitest";

import { checkGrades, parseGrades, renderReview, reviewItems, type AdviceDump, type ReviewItem } from "./adviceReview";

const item = (id: string, family: ReviewItem["family"] = "passives"): ReviewItem => ({
  id: `b/balanced/${family}/${id}`,
  build: "b",
  goal: "balanced",
  family,
  text: `Take ${id}`,
  rank: 1,
});

describe("advice review", () => {
  it("lists every failed engine part as an error, not as advice", () => {
    const e = { error: "PoB crashed" };
    const dump: AdviceDump = { build: e, conservative: { analysis: e, passives: e }, boss: { analysis: e, passives: e }, audit: e, readiness: e, cleanup: e };
    const items = reviewItems("b", dump, 90);
    expect(items.every((i) => i.family === "error")).toBe(true);
    expect(items.map((i) => i.text)).toContain("build failed: PoB crashed");
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it("leaves out PoE1-only parts for a PoE2 build", () => {
    const e = { error: "x" };
    const dump: AdviceDump = { build: { stats: { QuestRewardsMissing: 19 }, mainSkill: null }, conservative: { analysis: e, passives: e }, boss: { analysis: e, passives: e }, audit: e, readiness: e, cleanup: e };
    const items = reviewItems("b", dump, 90, "poe2");
    expect(items.map((i) => i.id)).toContain("b/any/health/quest-rewards");
    expect(items.filter((i) => /^(audit|readiness|cleanup)/.test(i.text))).toEqual([]);
  });

  it("reads grades back from a sheet it wrote", () => {
    const items = [item("Heart of Flame"), item("Elemental Overload"), item("Mind Over Matter")];
    const graded = renderReview(items, { [items[0].id]: { verdict: "good" }, [items[1].id]: { verdict: "bad", note: "a DoT build gains nothing from crits" } }, "# Sheet");
    expect(parseGrades(graded)).toEqual({
      [items[0].id]: { verdict: "good" },
      [items[1].id]: { verdict: "bad", note: "a DoT build gains nothing from crits" },
    });
  });

  it("accepts hand-written grades in either form", () => {
    const sheet = [
      "- Take A  ",
      "  `b/balanced/passives/A` · ✓",
      "  `b/balanced/passives/B` · bad: too far for 1%",
      "  `b/balanced/passives/C` · ✗",
      "  `b/balanced/passives/D` · not graded",
      "  `b/balanced/passives/E` · Good",
    ].join("\n");
    expect(parseGrades(sheet)).toEqual({
      "b/balanced/passives/A": { verdict: "good" },
      "b/balanced/passives/B": { verdict: "bad", note: "too far for 1%" },
      "b/balanced/passives/C": { verdict: "bad" },
      "b/balanced/passives/E": { verdict: "good" },
    });
  });

  it("flags bad advice that is still given, and grades for advice that is gone", () => {
    const items = [item("A"), item("B")];
    const r = checkGrades(items, { [items[0].id]: { verdict: "bad", note: "wrong" }, "b/balanced/passives/Z": { verdict: "good" } });
    expect(r.stillBad.map((x) => x.item.id)).toEqual([items[0].id]);
    expect(r.ungraded.map((x) => x.id)).toEqual([items[1].id]);
    expect(r.gone).toEqual(["b/balanced/passives/Z"]);
  });
});
