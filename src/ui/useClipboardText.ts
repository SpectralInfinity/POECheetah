import { useEffect, useRef } from "react";
import { readClipboard } from "./clipboard";

/** How often a clipboard watch looks for newly copied text. */
const POLL_MS = 1000;

/**
 * Calls `onText` with the clipboard's text, and again each time it changes,
 * while `enabled`. Nothing is kept or sent anywhere.
 */
export function useClipboardText(enabled: boolean, onText: (text: string) => void) {
  const last = useRef<string | null>(null);
  const handler = useRef(onText);
  handler.current = onText;
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let reading = false;
    const tick = async () => {
      if (reading) return;
      reading = true;
      const text = await readClipboard();
      reading = false;
      if (stopped || text === null || text === last.current) return;
      last.current = text;
      handler.current(text);
    };
    void tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [enabled]);
}
