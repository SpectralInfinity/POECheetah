import { useCallback, useRef } from "react";

/** How many results are kept: each can be a few megabytes. */
const KEEP = 8;

/**
 * Runs a calculation once per key and shares its result, also while it's
 * still running. The engine always answers the same for the same key; a
 * failed calculation is forgotten, so it can be tried again.
 */
export function useOnce() {
  const results = useRef(new Map<string, Promise<unknown>>());
  return useCallback(<T,>(key: string[], fn: () => Promise<T>): Promise<T> => {
    const all = results.current;
    const k = JSON.stringify(key);
    const hit = all.get(k) as Promise<T> | undefined;
    if (hit) return hit;
    const result = fn();
    all.set(k, result);
    result.catch(() => all.delete(k));
    if (all.size > KEEP) all.delete(all.keys().next().value!);
    return result;
  }, []);
}
