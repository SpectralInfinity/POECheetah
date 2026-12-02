import { describe, expect, it } from "vitest";
import { buildPlan, buildStyle, contentFit, farmingPlan, pathTo, PROGRESSION_330, type AtlasData } from "./atlas";

// A made-up tree: root - start - a - b(Maps notable) and start - c(Breach notable) - d - e(Breach notable), with a mastery shortcut that must not be used.
const node = (kind: AtlasData["nodes"][string]["kind"], links: string[], name = "", tags: string[] = [], stats: string[] = []) => ({
  name,
  kind,
  stats,
  group: null,
  links,
  tags,
});
const data: AtlasData = {
  version: "test",
  source: "made up",
  points: 10,
  nodes: {
    root: node("root", ["start"]),
    start: node("start", ["root", "a", "c", "m"]),
    a: node("small", ["start", "b"], "Map Tier"),
    b: node("notable", ["a"], "Shaping", ["Maps"], ["Your Maps have more higher tier Maps"]),
    c: node("notable", ["start", "d"], "Clawed Open", ["Breach"]),
    d: node("small", ["c", "e"], "Breach"),
    e: node("notable", ["d", "m"], "Kindled Flame", ["Breach"]),
    m: node("mastery", ["start", "e"], "Breach Mastery", ["Breach"]),
  },
};

describe("pathTo", () => {
  it("finds the cheapest path from what is allocated, never through a mastery", () => {
    expect(pathTo(data, new Set(["root", "start"]), "b")).toEqual(["a", "b"]);
    expect(pathTo(data, new Set(["root", "start"]), "e")).toEqual(["c", "d", "e"]);
    expect(pathTo(data, new Set(["root", "start", "c", "d"]), "e")).toEqual(["e"]);
  });
});

describe("buildPlan", () => {
  it("takes each step's notables cheapest first and counts travel", () => {
    const plan = buildPlan(data, [
      { label: "Map drops", tags: ["Maps"], notables: 1, why: "" },
      { label: "Breach", tags: ["Breach"], notables: 2, why: "" },
    ]);
    expect(plan.map((s) => [s.step.label, s.notables.map((n) => [n.name, n.cost]), s.pointsAfter])).toEqual([
      ["Map drops", [["Shaping", 2]], 2],
      ["Breach", [["Clawed Open", 1], ["Kindled Flame", 2]], 5],
    ]);
  });

  it("stops at the point budget", () => {
    const plan = buildPlan(data, [{ label: "Breach", tags: ["Breach"], notables: 2, why: "" }], 2);
    expect(plan[0].notables.map((n) => n.name)).toEqual(["Clawed Open"]);
  });
});

describe("build fit", () => {
  it("puts content where monsters come to you first for a Righteous Fire build, timed content last", () => {
    expect(buildStyle(["Fireball of Radiation", "Righteous Fire"])).toBe("close-range");
    expect(buildStyle(["Cyclone"])).toBe("general");
    const fit = contentFit("close-range");
    expect(fit[0].style).toBe("comes to you");
    expect(fit[fit.length - 1].style).toBe("timed");
    const farming = farmingPlan("close-range");
    expect(farming.steps.slice(1, 4).map((s) => s.label)).toEqual(["Breach", "Ritual", "Ultimatum"]);
    expect(PROGRESSION_330.steps[0].tags).toEqual(["Maps"]);
  });
});
