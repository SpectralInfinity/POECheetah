import { describe, expect, it } from "vitest";
import { allocatedNodes, treeChanges, type PatchChanges } from "./treeChanges";

const xml = `<PathOfBuilding2><Tree activeSpec="2"><Spec title="Old" nodes="9"/><Spec title="New" nodes="1,2,3,4"/></Tree></PathOfBuilding2>`;
const trap = { name: "Trap Speed", before: ["10% faster", "+5 Dexterity"], after: ["12% faster", "+5 Dexterity"] };
const patches: PatchChanges[] = [
  { patch: "1.2", from: "1.1", changes: { 1: trap, 2: trap, 3: { name: "Gone", before: ["Old text"], after: null }, 9: trap } },
  { patch: "1.1", from: "1.0", changes: { 9: trap } },
];

describe("passives a patch changed", () => {
  it("reads the active tree's passives", () => {
    expect(allocatedNodes(xml)).toEqual(["1", "2", "3", "4"]);
    expect(allocatedNodes("<PathOfBuilding2/>")).toEqual([]);
  });

  it("lists the build's changed passives once each, with only the lines that changed", () => {
    expect(treeChanges(xml, patches)).toEqual([
      {
        patch: "1.2",
        from: "1.1",
        changes: [
          { name: "Trap Speed", before: ["10% faster"], after: ["12% faster"], count: 2 },
          { name: "Gone", before: ["Old text"], after: null, count: 1 },
        ],
      },
    ]);
  });
});
