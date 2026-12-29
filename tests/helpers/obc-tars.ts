import type { Tool } from "../../src/ai/agent";
import { type MemoryData, TarsMemory } from "../../src/ai/memory";
import type { OpenRouter } from "../../src/ai/openrouter";
import { TarsAgent } from "../../src/ai/tars-agent";

/** TARS for the on-board computer's `tars`: his real agent on the client given, a tool that notes what it did, his memory kept here. */
export function obcTars(or: OpenRouter) {
  const did: unknown[] = [];
  const aloud: string[] = [];
  const tools = [
    { name: "controls", description: "", params: { gear: { type: "boolean" } }, run: (a: unknown) => (did.push(a), "done") },
  ] as Tool[];
  let data: MemoryData | null = null;
  const memory = new TarsMemory({ get: () => data, set: (d: MemoryData) => void (data = d) } as never);
  const agent = new TarsAgent({
    ...{ or, memory, tools: () => tools, lang: () => "en" as const, say: (s: string) => void aloud.push(s) },
    ...{ onAction: () => {}, onBusy: () => {} },
    personality: () => ({ humour: 0.6, honesty: 0.9 }) as never,
    flight: () => ({}) as never,
  });
  return { agent, memory, did, aloud, bh: { tars: { agent, tools: () => tools } } };
}
/** the page's handle, as the shell looks for it */
export const setBh = (bh: unknown) => {
  const g = globalThis as { __bh?: unknown };
  const before = g.__bh;
  g.__bh = bh;
  return () => void (g.__bh = before);
};
