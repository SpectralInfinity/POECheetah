import { invoke } from "@tauri-apps/api/core";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Game } from "../core/game";
import {
  gameOfLog,
  lastLineTime,
  lastSession,
  logInUse,
  parseLog,
  SESSION_GAP,
  summarize,
  type LogEvent,
  type Session,
} from "../core/gamelog";
import { isTauri } from "../data/db";
import { message } from "./format";
// Browser preview (`npm run dev`) can't read files: the made-up test log stands in.
import previewLog from "../core/__fixtures__/client-log.txt?raw";

const PATH_KEY = "poecheetah.logPath";
const CHARACTER_KEYS: Record<Game, string> = { poe1: "poecheetah.character", poe2: "poecheetah.character.poe2" };
/** How often a live tracker reads the log's new lines. */
const POLL_MS = 2000;
/** Every how many of those reads it checks whether the other game's log is the one being written. */
const CHECK_EVERY = 5;
/** Enough of a log's end to find its last line's time. */
const PEEK_BYTES = 64 * 1024;

const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembering it is fine.
  }
};

export const savedLogPath = () => read(PATH_KEY);
export const saveLogPath = (p: string) => write(PATH_KEY, p);
/** The character named for each game ("" when left to the level-ups). */
export type Characters = Record<Game, string>;
export const savedCharacters = (): Characters => ({ poe1: read(CHARACTER_KEYS.poe1), poe2: read(CHARACTER_KEYS.poe2) });
export const saveCharacters = (c: Characters) => {
  write(CHARACTER_KEYS.poe1, c.poe1);
  write(CHARACTER_KEYS.poe2, c.poe2);
};

interface Chunk {
  text: string;
  from: number;
  to: number;
  size: number;
}

/** The games' logs found on this computer: the usual places, and next to the `known` log's game. */
export async function logCandidates(known = ""): Promise<string[]> {
  return isTauri() ? invoke<string[]>("log_candidates", { known: known || null }) : ["(browser preview: a made-up log)"];
}

/** New log text since `from`, or the log's last 8 MB when `from` is missing (enough for a day's play). */
async function readLog(path: string, from?: number): Promise<Chunk> {
  if (!isTauri()) return from === undefined ? { text: previewLog, from: 0, to: 1, size: 1 } : { text: "", from, to: from, size: 1 };
  return invoke<Chunk>("log_read", { path, from: from ?? null, tail: null });
}

/** The log being written now, of `current` and the others found (only one `game`'s, when given). */
async function findLogInUse(current: string, others: string[], game?: Game): Promise<string> {
  if (!isTauri()) return current;
  const paths = [...new Set([current, ...others])].filter((p) => p && (!game || gameOfLog(p) === game));
  if (paths.length < 2) return paths[0] ?? current;
  const logs = await Promise.all(
    paths.map(async (path) => {
      try {
        const chunk = await invoke<Chunk>("log_read", { path, from: null, tail: PEEK_BYTES });
        return { path, last: lastLineTime(chunk.text) };
      } catch {
        return { path, last: null };
      }
    }),
  );
  return logInUse(paths.includes(current) ? current : paths[0], logs);
}

/**
 * Follows the game log (design doc §3.4): reads the last session once, then,
 * while `live`, the new lines every two seconds. Live, it follows whichever
 * game's log is being written (`path` is where it starts), or only one
 * `game`'s. Shared by the Run tracker panel and the overlay window, which
 * each read the file themselves.
 */
export function useRunTracker(path: string, characters: Characters, live: boolean, game?: Game) {
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [file, setFile] = useState(path);
  const offset = useRef<number | null>(null);
  const following = useRef(path);
  const others = useRef<string[]>([]);

  /** Reads a log's last session from scratch, and goes on from its end. */
  const open = useCallback(async (log: string) => {
    offset.current = null;
    following.current = log;
    const chunk = await readLog(log);
    if (following.current !== log) return;
    offset.current = chunk.to;
    setFile(log);
    setEvents(lastSession(parseLog(chunk.text)));
    setError("");
  }, []);

  /** Reads `path`'s last session or, to follow live, that of the log in use. */
  const load = useCallback(
    async (follow: boolean) => {
      setError("");
      try {
        if (follow) others.current = await logCandidates(path).catch(() => []);
        await open(follow ? await findLogInUse(path, others.current, game) : path);
      } catch (e) {
        offset.current = null;
        setError(message(e));
      }
    },
    [path, game, open],
  );

  useEffect(() => {
    if (!live || !path) return;
    let stopped = false;
    let busy = false;
    let ticks = 0;
    const tick = async () => {
      setNow(Date.now());
      if (offset.current === null || busy) return;
      busy = true;
      try {
        if (++ticks % CHECK_EVERY === 0) {
          const inUse = await findLogInUse(following.current, others.current, game);
          if (stopped) return;
          if (inUse !== following.current) return await open(inUse);
        }
        const log = following.current;
        const chunk = await readLog(log, offset.current);
        if (stopped || following.current !== log) return;
        offset.current = chunk.to;
        const added = parseLog(chunk.text);
        if (added.length) setEvents((old) => lastSession([...old, ...added]));
      } catch (e) {
        if (!stopped) setError(message(e));
      } finally {
        busy = false;
      }
    };
    const id = window.setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [live, path, game, open]);

  // Following live, the session runs until now, unless play stopped (a long break ends it).
  const last = events.length ? events[events.length - 1].at : 0;
  const stale = events.length > 0 && now - last > SESSION_GAP;
  const logGame = gameOfLog(file);
  const session: Session | null = events.length ? summarize(events, characters[logGame], live && !stale ? now : undefined) : null;
  return { session, stale, error, load, loaded: offset.current !== null, file, logGame };
}

export const OVERLAY_WINDOW = "run-overlay";

/** Opens the run overlay (always on top, no frame, draggable), or closes it when open. */
export async function toggleOverlay(): Promise<boolean> {
  const open = await WebviewWindow.getByLabel(OVERLAY_WINDOW);
  if (open) {
    await open.close();
    return false;
  }
  const win = new WebviewWindow(OVERLAY_WINDOW, {
    url: "index.html#run-overlay",
    title: "POE Cheetah · Runs",
    width: 300,
    height: 120,
    alwaysOnTop: true,
    decorations: false,
    transparent: true,
    skipTaskbar: true,
    resizable: false,
    shadow: false,
  });
  await new Promise<void>((resolve, reject) => {
    win.once("tauri://created", () => resolve()).catch(reject);
    win.once("tauri://error", (e) => reject(new Error(String(e.payload)))).catch(reject);
  });
  return true;
}

/** Lets clicks go through the overlay to the game (it can't be dragged then). */
export async function setOverlayClickThrough(on: boolean): Promise<void> {
  const open = await WebviewWindow.getByLabel(OVERLAY_WINDOW);
  await open?.setIgnoreCursorEvents(on);
}
