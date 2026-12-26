// Run tracker (design doc §3.4): the game's log, `Client.txt`. It records
// areas entered, deaths, level-ups and whispers, with times; never loot,
// damage or gear. Line formats from community parsers; the owner's log
// confirms the area generation line ("[DEBUG Client N] Generating level 83
// area "MapWorldsPark" with seed N"), so maps are told apart by id and seed.
// PoE2 names the area entered as "[SCENE] Set Source [Name]" instead of "You
// have entered Name." (from community tools that checked it on real 1.0 logs;
// not yet seen on the owner's).

import type { Game } from "./game";

export type LogEvent =
  | { kind: "generated"; at: number; level: number; areaId: string; seed: string }
  | { kind: "entered"; at: number; area: string }
  | { kind: "slain"; at: number; name: string }
  | { kind: "level"; at: number; name: string; className: string; level: number }
  | { kind: "whisper"; at: number; from: boolean; name: string; text: string }
  | { kind: "afk"; at: number; on: boolean };

const PREFIX = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2}) .*?\[\w+ Client \d+\] (.*)$/;

/** Reads log lines; anything else is skipped. Times are the log's (local) clock, in ms. */
export function parseLog(text: string): LogEvent[] {
  const out: LogEvent[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(PREFIX);
    if (!m) continue;
    const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    const msg = m[7];
    let x: RegExpMatchArray | null;
    if ((x = msg.match(/^Generating level (\d+) area "([^"]+)"(?: with seed (\d+))?/))) {
      out.push({ kind: "generated", at, level: +x[1], areaId: x[2], seed: x[3] ?? "" });
    } else if ((x = msg.match(/^: You have entered (.+)\.$/))) {
      out.push({ kind: "entered", at, area: x[1] });
    } else if ((x = msg.match(/^\[SCENE\] Set Source \[(.+)\]$/))) {
      // "(null)" and "(unknown)" while loading, and act names, aren't areas.
      if (!/^\(.*\)$|^Act \d+$/.test(x[1])) out.push({ kind: "entered", at, area: x[1] });
    } else if ((x = msg.match(/^: (\S+) (?:has been slain|has committed suicide)\.$/))) {
      out.push({ kind: "slain", at, name: x[1] });
    } else if ((x = msg.match(/^: (\S+) \(([^)]+)\) is now level (\d+)$/))) {
      out.push({ kind: "level", at, name: x[1], className: x[2], level: +x[3] });
    } else if ((x = msg.match(/^@(From|To) (?:<[^>]*> )?([^:]+): (.*)$/))) {
      out.push({ kind: "whisper", at, from: x[1] === "From", name: x[2], text: x[3] });
    } else if ((x = msg.match(/^: AFK mode is now (ON|OFF)/))) {
      out.push({ kind: "afk", at, on: x[1] === "ON" });
    }
  }
  return out;
}

// --- Which log ------------------------------------------------------------------

/** Whose log a path is, by its folder ("Path of Exile 2\\logs\\Client.txt"). */
export function gameOfLog(path: string): Game {
  return /path of exile 2/i.test(path) ? "poe2" : "poe1";
}

/** When the log's last line was written (its own clock), whatever the line says; null without one. */
export function lastLineTime(text: string): number | null {
  const m = [...text.matchAll(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2}) /gm)].pop();
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
}

/** Another log must be this much newer to be followed instead (both games can be open). */
const SWITCH_AFTER = 60 * 1000;

/** The log to follow: the one being written now, staying with `current` unless another is clearly newer. */
export function logInUse(current: string, logs: { path: string; last: number | null }[]): string {
  const mine = logs.find((l) => l.path === current)?.last ?? null;
  const newest = logs.reduce<{ path: string; last: number } | null>(
    (best, l) => (l.last !== null && (!best || l.last > best.last) ? { path: l.path, last: l.last } : best),
    null,
  );
  return newest && (mine === null || newest.last > mine + SWITCH_AFTER) ? newest.path : current;
}

// --- Areas ---------------------------------------------------------------------

/** Towns and other safe hubs (the campaign's and league hubs'); hideouts end in "Hideout". */
const TOWNS = new Set([
  "Lioneye's Watch",
  "The Forest Encampment",
  "The Sarn Encampment",
  "Highgate",
  "Overseer's Tower",
  "The Bridge Encampment",
  "Oriath",
  "Oriath Docks",
  "Karui Shores",
  "The Rogue Harbour",
  "Azurite Mine",
  "The Menagerie",
  "Kingsmarch",
]);

export type AreaKind = "hideout" | "town" | "map" | "other";

/** What an area is: a safe place, a map (by its generated id when known), or other content. */
export function areaKind(name: string, areaId?: string): AreaKind {
  if (/hideout/i.test(name) || /hideout/i.test(areaId ?? "")) return "hideout";
  if (TOWNS.has(name) || /town/i.test(areaId ?? "")) return "town";
  if (areaId !== undefined) return /^Map/.test(areaId) && !/Hideout/.test(areaId) ? "map" : "other";
  return "other";
}

/**
 * The part of the campaign an area id belongs to, or null outside it. PoE2:
 * "G3_4" is Act 3, "C_G3_4" its Cruel version, "P1_2" an interlude. PoE1:
 * "1_3_2" and "2_6_2" (part, act, area).
 */
export function campaignAct(areaId: string): string | null {
  let m: RegExpMatchArray | null;
  if ((m = areaId.match(/^(C_)?G(\d+)_/i))) return `Act ${m[2]}${m[1] ? " (Cruel)" : ""}`;
  if ((m = areaId.match(/^(?:C_)?P(\d+)_/i))) return `Interlude ${m[1]}`;
  if ((m = areaId.match(/^[12]_(\d+)_/))) return `Act ${m[1]}`;
  return null;
}

// --- Runs and sessions -------------------------------------------------------------

export interface Run {
  /** The map's name, as entered. */
  area: string;
  /** Area level, when the log says. */
  level?: number;
  start: number;
  end: number;
  /** Time spent in the map (and areas opened from it), not in hideout or town. */
  active: number;
  deaths: number;
}

/** A campaign area; `start` to `end` spans every visit to it, `active` is the time spent inside. */
export interface Zone extends Run {
  act: string;
}

export interface LevelUp {
  at: number;
  level: number;
}

export interface Session {
  start: number;
  end: number;
  runs: Run[];
  /** Campaign areas (not towns), in the order first entered. */
  zones: Zone[];
  /** What was played last: story areas or maps; null when neither. */
  playing: "campaign" | "maps" | null;
  /** Deaths of the character, in maps or elsewhere. */
  deaths: number;
  /** Time in hideouts and towns. */
  idle: number;
  /** Time AFK. */
  afk: number;
  levels: LevelUp[];
  /** The character whose deaths and levels count (the one levelling, or the one named). */
  character: string | null;
  /** The area entered last, and since when (the overlay's timer). */
  current: { area: string; kind: AreaKind; since: number; inRun: boolean } | null;
}

/** A break this long between log lines starts a new play session. */
export const SESSION_GAP = 30 * 60 * 1000;

/** The events of the last play session (after the last long break). */
export function lastSession(events: LogEvent[]): LogEvent[] {
  let start = 0;
  for (let i = 1; i < events.length; i++) {
    if (events[i].at - events[i - 1].at > SESSION_GAP) start = i;
  }
  return events.slice(start);
}

/** The character the log levels most, when the player hasn't named one. */
function guessCharacter(events: LogEvent[]): string | null {
  const counts = new Map<string, number>();
  for (const e of events) if (e.kind === "level") counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * The character whose deaths and levels count: the one named, unless the
 * session never mentions it while levelling another (the player switched).
 */
function characterOf(events: LogEvent[], named?: string | null): string | null {
  const name = named?.trim();
  const seen = name && events.some((e) => (e.kind === "level" || e.kind === "slain") && e.name === name);
  return seen ? name : guessCharacter(events) || name || null;
}

/**
 * Turns a session's events into map runs. A run starts on entering a map and
 * lasts until another map is entered: going back to the hideout and through
 * the portal again (same seed, or same name when the log has no seeds) is
 * the same run. Time in hideouts and towns isn't the map's. A campaign area
 * is counted once, however often it's visited; one generated anew (another
 * seed) counts to the same area.
 */
export function summarize(events: LogEvent[], character?: string | null, now?: number): Session {
  const me = characterOf(events, character);
  // Logs that name area ids name them for every map: an area without one isn't a map then.
  const hasIds = events.some((e) => e.kind === "generated");
  const zones = new Map<string, Zone>();
  let zone = null as Zone | null;
  let playing: Session["playing"] = null;
  const runs: Run[] = [];
  const levels: LevelUp[] = [];
  let pending: { areaId: string; level: number; seed: string } | null = null;
  let current = null as Session["current"];
  let run = null as (Run & { key: string }) | null;
  let idle = 0;
  let afk = 0;
  let afkSince: number | null = null;
  let deaths = 0;

  const leave = (at: number) => {
    if (!current) return;
    const spent = Math.max(0, at - current.since);
    if (current.kind === "hideout" || current.kind === "town") idle += spent;
    else if (current.inRun && run) {
      run.active += spent;
      run.end = at;
    } else if (zone) {
      zone.active += spent;
      zone.end = at;
    }
  };

  for (const e of events) {
    if (e.kind === "generated") pending = { areaId: e.areaId, level: e.level, seed: e.seed };
    else if (e.kind === "entered") {
      // The area we're in already, named again: a log can hold both of the games' ways of saying it.
      if (!pending && current?.area === e.area) continue;
      leave(e.at);
      const info = pending;
      pending = null;
      const kind = info ? areaKind(e.area, info.areaId) : areaKind(e.area);
      const fromSafety: boolean = !current || current.kind === "hideout" || current.kind === "town";
      // Without area ids, any area outside hideouts and towns entered from one is a map.
      const isMap: boolean = kind === "map" || (!hasIds && kind === "other" && fromSafety);
      // Areas opened from a map (side areas, abyssal depths) count to its run.
      const inRun: boolean = isMap || (kind === "other" && !fromSafety && !!current?.inRun);
      current = { area: e.area, kind: isMap ? "map" : kind, since: e.at, inRun };
      const act = info && kind === "other" ? campaignAct(info.areaId) : null;
      if (info && act) {
        zone = zones.get(info.areaId) ?? { area: e.area, act, level: info.level, start: e.at, end: e.at, active: 0, deaths: 0 };
        zones.set(info.areaId, zone);
        playing = "campaign";
      } else if (info || kind !== "other") zone = null;
      if (isMap) {
        playing = "maps";
        const key = info?.seed ? `${info.areaId}#${info.seed}` : e.area;
        if (!run || run.key !== key) {
          if (run) runs.push(stripKey(run));
          run = { key, area: e.area, level: info?.level, start: e.at, end: e.at, active: 0, deaths: 0 };
        }
      }
    } else if (e.kind === "slain" && (!me || e.name === me)) {
      deaths++;
      if (run && current?.inRun) run.deaths++;
      else if (zone) zone.deaths++;
    } else if (e.kind === "level" && (!me || e.name === me)) levels.push({ at: e.at, level: e.level });
    else if (e.kind === "afk") {
      if (e.on) afkSince = e.at;
      else if (afkSince !== null) {
        afk += e.at - afkSince;
        afkSince = null;
      }
    }
  }
  const end = Math.max(now ?? 0, events.length ? events[events.length - 1].at : 0);
  leave(end);
  if (afkSince !== null) afk += end - afkSince;
  if (run) runs.push(stripKey(run));
  return { start: events[0]?.at ?? end, end, runs, zones: [...zones.values()], playing, deaths, idle, afk, levels, character: me, current };
}

const stripKey = ({ key: _key, ...run }: Run & { key: string }): Run => run;

export interface SessionStats {
  hours: number;
  maps: number;
  mapsPerHour: number;
  /** Median time in a map (ms). */
  medianMap: number;
  /** Campaign areas visited, and the median time in one (ms). */
  zones: number;
  medianZone: number;
  /** Deaths per map name, most first. */
  deathsByMap: { area: string; runs: number; deaths: number }[];
  /** Levels gained this session and the pace; null without level-ups. */
  leveling: { from: number; to: number; perHour: number; lastLevelMinutes: number | null } | null;
  /** Share of the session in hideouts and towns. */
  idleShare: number;
}

const HOUR = 3600 * 1000;

/** The middle time spent, 0 without any. */
function medianActive(runs: Run[]): number {
  const times = runs.map((r) => r.active).sort((a, b) => a - b);
  const mid = times.length >> 1;
  return times.length ? (times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2) : 0;
}

export function sessionStats(s: Session): SessionStats {
  const hours = Math.max(0, (s.end - s.start - s.afk) / HOUR);
  const byMap = new Map<string, { area: string; runs: number; deaths: number }>();
  for (const r of s.runs) {
    const m = byMap.get(r.area) ?? { area: r.area, runs: 0, deaths: 0 };
    m.runs++;
    m.deaths += r.deaths;
    byMap.set(r.area, m);
  }
  const lv = s.levels;
  const leveling =
    lv.length > 0
      ? {
          from: lv[0].level - 1,
          to: lv[lv.length - 1].level,
          perHour: hours > 0 ? lv.length / hours : 0,
          lastLevelMinutes: lv.length > 1 ? (lv[lv.length - 1].at - lv[lv.length - 2].at) / 60000 : null,
        }
      : null;
  return {
    hours,
    maps: s.runs.length,
    mapsPerHour: hours > 0 ? s.runs.length / hours : 0,
    medianMap: medianActive(s.runs),
    zones: s.zones.length,
    medianZone: medianActive(s.zones),
    deathsByMap: [...byMap.values()].filter((m) => m.deaths > 0).sort((a, b) => b.deaths - a.deaths || b.runs - a.runs),
    leveling,
    idleShare: s.end > s.start ? s.idle / (s.end - s.start) : 0,
  };
}

/** 754000 → "12:34", 4000000 → "1:06:40". */
export function clock(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
