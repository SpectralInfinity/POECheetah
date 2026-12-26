import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { areaKind, campaignAct, clock, gameOfLog, lastLineTime, lastSession, logInUse, parseLog, sessionStats, summarize } from "./gamelog";

const LOG = readFileSync(new URL("./__fixtures__/client-log.txt", import.meta.url), "utf8");
const at = (hms: string) => new Date(`2026-11-01T${hms}`).getTime();

describe("game log lines", () => {
  it("reads areas, deaths, level-ups, whispers and AFK; skips the rest", () => {
    const e = parseLog(`${LOG}\nnot a log line\n2026/11/01 19:31:05 1 2 [INFO Client 4321] Connecting to instance server at 1.2.3.4:6112\n`);
    expect(e[0]).toEqual({ kind: "entered", at: at("18:00:00"), area: "Celestial Hideout" });
    expect(e.find((x) => x.kind === "generated")).toEqual({ kind: "generated", at: at("19:00:00"), level: 68, areaId: "HideoutCelestial", seed: "1" });
    expect(e.filter((x) => x.kind === "slain").map((x) => x.kind === "slain" && x.name)).toEqual(["Poison_Rel", "Party_Friend", "Poison_Rel"]);
    expect(e.find((x) => x.kind === "level")).toMatchObject({ name: "Poison_Rel", className: "Scion", level: 95 });
    expect(e.find((x) => x.kind === "whisper")).toMatchObject({ from: true, name: "Some_Buyer" });
    expect(e.filter((x) => x.kind === "afk").length).toBe(2);
    expect(e.length).toBe(parseLog(LOG).length);
  });

  it("reads the area generation line as the game writes it (shape confirmed on the owner's log, 2026-11-03)", () => {
    const line = '2026/07/11 21:14:05 81234567 1a2b3c4d [DEBUG Client 50123] Generating level 83 area "MapWorldsPark" with seed 123456789';
    expect(parseLog(line)).toEqual([
      { kind: "generated", at: new Date(2026, 6, 11, 21, 14, 5).getTime(), level: 83, areaId: "MapWorldsPark", seed: "123456789" },
    ]);
    expect(areaKind("Park", "MapWorldsPark")).toBe("map");
  });

  it("tells hideouts, towns, maps and other content apart", () => {
    expect(areaKind("Celestial Hideout")).toBe("hideout");
    expect(areaKind("Lioneye's Watch")).toBe("town");
    expect(areaKind("Cemetery", "MapWorldsCemetery")).toBe("map");
    expect(areaKind("Azurite Mine", "Delve_Main")).toBe("town");
    expect(areaKind("Forgotten Grotto", "SideArea_VaalTemple")).toBe("other");
    expect(areaKind("Cemetery")).toBe("other");
  });
});

describe("runs and sessions", () => {
  const events = parseLog(LOG);

  it("starts a new session after a long break", () => {
    const s = lastSession(events);
    expect(s[0].at).toBe(at("19:00:00"));
  });

  it("counts a map once across portals, and side areas as part of it", () => {
    const s = summarize(lastSession(events));
    expect(s.character).toBe("Poison_Rel");
    expect(s.runs.map((r) => [r.area, r.level, r.deaths, clock(r.active)])).toEqual([
      // 19:00:35–19:03:25 and 19:04:30–19:07:35: one run, through a portal.
      ["Cemetery", 83, 1, "5:55"],
      // 19:08:40–19:14:55, the Vaal side area included.
      ["Crimson Temple", 83, 1, "6:15"],
    ]);
    // A party member's death isn't counted.
    expect(s.deaths).toBe(2);
    expect(s.levels.map((l) => l.level)).toEqual([95, 96]);
    expect(s.afk).toBe(10 * 60 * 1000);
    // Delve (from the hideout) isn't a map run, nor added to the last one.
    expect(s.current).toMatchObject({ area: "Celestial Hideout", kind: "hideout" });
  });

  it("gives maps per hour, the median map, deaths per map and leveling pace", () => {
    const st = sessionStats(summarize(lastSession(events)));
    // 19:00:00–19:31:00 = 31 min, minus 10 AFK = 21 min.
    expect(st.hours).toBeCloseTo(21 / 60);
    expect(st.maps).toBe(2);
    expect(st.mapsPerHour).toBeCloseTo(2 / (21 / 60));
    expect(clock(st.medianMap)).toBe("6:05");
    expect(st.deathsByMap).toEqual([
      { area: "Cemetery", runs: 1, deaths: 1 },
      { area: "Crimson Temple", runs: 1, deaths: 1 },
    ]);
    expect(st.leveling).toEqual({ from: 94, to: 96, perHour: 2 / (21 / 60), lastLevelMinutes: 24.5 });
  });

  it("counts deaths of a named character only, and keeps the timer running until now", () => {
    const s = summarize(lastSession(events), "Party_Friend", at("19:40:00"));
    expect(s.deaths).toBe(1);
    expect(s.levels).toEqual([]);
    expect(s.end).toBe(at("19:40:00"));
  });

  it("without area ids, treats an area entered from a hideout or town as a map, by name", () => {
    const noIds = parseLog(LOG.split("\n").filter((l) => !l.includes("Generating")).join("\n"));
    const s = summarize(lastSession(noIds));
    // The limit of names alone: a Delve node entered from Azurite Mine looks like a map.
    expect(s.runs.map((r) => r.area)).toEqual(["Cemetery", "Crimson Temple", "Abyssal Depths"]);
    expect(s.runs[1].deaths).toBe(1);
  });
});

it("formats durations", () => {
  expect(clock(754_000)).toBe("12:34");
  expect(clock(4_000_000)).toBe("1:06:40");
});

describe("PoE2's log", () => {
  it("reads zone changes from its [SCENE] lines and ascendancy names with spaces", () => {
    const events = parseLog(readFileSync(new URL("./__fixtures__/client-log-poe2.txt", import.meta.url), "utf8"));
    expect(events.filter((e) => e.kind === "entered").map((e) => e.kind === "entered" && e.area)).toEqual(["Felled Hideout", "Augury", "Felled Hideout"]);
    const s = summarize(events);
    expect(s.runs.map((r) => [r.area, r.level, r.deaths, clock(r.active)])).toEqual([["Augury", 79, 1, "5:01"]]);
    expect(s.levels).toMatchObject([{ level: 88 }]);
    expect(events.find((e) => e.kind === "level")).toMatchObject({ className: "Acolyte of Chayula" });
    expect(s.current).toMatchObject({ area: "Felled Hideout", kind: "hideout" });
  });

  it("doesn't count an area twice when a log names it both ways", () => {
    const line = (s: string, text: string) => `2026/12/20 18:0${s} 1 2 [INFO Client 1] ${text}`;
    const log = [
      '2026/12/20 18:00:00 1 2 [DEBUG Client 1] Generating level 79 area "MapAugury" with seed 5',
      line("0:03", "[SCENE] Set Source [Augury]"),
      line("0:04", ": You have entered Augury."),
      line("2:00", "[SCENE] Set Source [Act 1]"),
      line("2:03", ": You have entered Felled Hideout."),
    ].join("\n");
    expect(summarize(parseLog(log)).runs).toHaveLength(1);
  });
});

describe("the campaign", () => {
  const STORY = readFileSync(new URL("./__fixtures__/client-log-poe2-campaign.txt", import.meta.url), "utf8");
  const story = parseLog(STORY);

  it("tells an area's act from its id, in both games", () => {
    expect(["G3_2_1", "C_G2_4", "P1_3", "1_3_2", "2_6_2"].map(campaignAct)).toEqual(["Act 3", "Act 2 (Cruel)", "Interlude 1", "Act 3", "Act 6"]);
    expect(["MapAugury", "HideoutFelled", "G_Endgame_Town", "Delve_Main"].map(campaignAct)).toEqual([null, null, null, null]);
  });

  it("counts each PoE2 story area once, with its time and deaths, and no maps", () => {
    const s = summarize(story);
    expect(s.runs).toEqual([]);
    expect(s.playing).toBe("campaign");
    expect(s.zones.map((z) => [z.area, z.act, z.level, clock(z.active), z.deaths])).toEqual([
      // 20:01:02–20:06:02 (opening the world map isn't leaving), and 20:09:02–20:10:02.
      ["Infested Barrens", "Act 3", 34, "6:00", 2],
      ["Jungle Ruins", "Act 3", 35, "2:00", 1],
    ]);
    expect(s.deaths).toBe(3);
    expect(s.current).toMatchObject({ area: "Infested Barrens", kind: "other" });
    expect(sessionStats(s)).toMatchObject({ zones: 2, maps: 0, medianZone: 4 * 60 * 1000 });
  });

  it("counts the character being played when the one named is another", () => {
    expect(summarize(story, "Old_Character")).toMatchObject({ character: "Story_Exile", deaths: 3 });
  });

  it("goes back to maps once one is entered", () => {
    const more = parseLog(
      ['Generating level 65 area "MapAugury" with seed 9', "[SCENE] Set Source [Augury]", ": Story_Exile has been slain."]
        .map((text, i) => `2026/12/20 20:11:0${i} 1 2 [INFO Client 1] ${text}`)
        .join("\n"),
    );
    const s = summarize([...story, ...more]);
    expect(s.playing).toBe("maps");
    expect(s.runs).toMatchObject([{ area: "Augury", deaths: 1 }]);
    expect(s.zones.map((z) => z.deaths)).toEqual([2, 1]);
  });
});

describe("which game's log to follow", () => {
  const line = (hms: string) => `2026/12/20 ${hms} 1 2 [INFO Client 1] anything\n`;
  const poe1 = "C:\\Games\\Path of Exile\\logs\\Client.txt";
  const poe2 = "C:\\Games\\Path of Exile 2\\logs\\Client.txt";
  const last = (hms: string) => lastLineTime(line("10:00:00") + line(hms));

  it("reads the game from the path and the last line's time from any line", () => {
    expect([gameOfLog(poe1), gameOfLog(poe2)]).toEqual(["poe1", "poe2"]);
    expect(last("20:00:00")).toBe(new Date("2026-12-20T20:00:00").getTime());
    expect(lastLineTime("no times\n")).toBeNull();
  });

  it("switches to the log being written, and stays when neither is clearly newer", () => {
    const logs = (a: string, b: string) => [
      { path: poe1, last: last(a) },
      { path: poe2, last: last(b) },
    ];
    expect(logInUse(poe1, logs("12:00:00", "20:00:00"))).toBe(poe2);
    expect(logInUse(poe1, logs("20:00:00", "20:00:30"))).toBe(poe1);
    expect(logInUse(poe2, logs("12:00:00", "20:00:00"))).toBe(poe2);
    // The chosen log can't be read, or is empty.
    expect(logInUse(poe1, [{ path: poe1, last: null }, { path: poe2, last: last("20:00:00") }])).toBe(poe2);
    expect(logInUse(poe1, [{ path: poe1, last: null }])).toBe(poe1);
  });
});
