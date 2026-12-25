import { Blob as NodeBlob } from "node:buffer";

// Tests never call the network (AGENTS.md): poe.ninja, trade and PoB responses come
// from made-up fixtures in src/core/__fixtures__/. A test that needs fetch stubs it
// with vi.stubGlobal("fetch", ...), which replaces this guard for that test.
globalThis.fetch = (input: unknown) => {
  throw new Error(`Tests never call the network; tried to fetch ${String(input)}. Use a fixture and vi.stubGlobal.`);
};

// Component tests run in jsdom, whose Blob has no stream(); build codes need it.
if (!Blob.prototype.stream) globalThis.Blob = NodeBlob as unknown as typeof Blob;
