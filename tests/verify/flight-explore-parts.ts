// The aircraft's exploration shared between processes (27 Dec 2026): its worlds, its flights to their end and its probes do not know
// each other, and one after the other they were the longest file of all — 13 min here, 15 to 35 on the CI's runner, where it was cut
// at its 30 min with nothing found. Each process takes the next piece when it has done one, the long ones first; what they found is
// put together (the causes, the machine's edges walked) and judged by flight-explore.test.ts as before.
import { cpus } from "node:os";
import { explore } from "./explorer";
import { END_RUNS, flyToEnd, guidanceEdges, machineSeen, PROBES, probeFrom, show, spec } from "./flight-explore-lib";
import { loadEdwardsData, WORLDS } from "./flight-world";

export interface Found {
  causes: Map<string, string[]>;
  thrown: unknown[];
  /** the machine's steps really taken, and its edges they are */
  seen: Set<string>;
  edges: Set<string>;
}

interface Piece {
  id: string;
  run(causes: Map<string, string[]>): unknown[];
}

/** One world explored: its violations' causes, what threw. */
export function exploreWorld(w: (typeof WORLDS)[number], causes: Map<string, string[]>): unknown[] {
  const r = explore(spec(causes, {}, w, w === WORLDS[0] ? "" : `[${w.id}] `));
  console.log(`  world ${w.id} — ${w.text}`);
  show(r, causes);
  return r.thrown.map((x) => ({ world: w.id, ...x }));
}

export const PIECES: Piece[] = [
  ...WORLDS.map((w) => ({ id: `world ${w.id}`, run: (causes: Map<string, string[]>) => exploreWorld(w, causes) })),
  ...END_RUNS.map((e) => ({ id: `end ${e.world}:${e.path}`, run: (causes: Map<string, string[]>) => (flyToEnd(e, causes), []) })),
  ...PROBES.map((p, i) => ({
    id: `probe ${i} ${p.world}:${p.path}`,
    run: (causes: Map<string, string[]>) => (probeFrom(p, causes), []),
  })),
];

const SLOW_MS = 300_000;

interface Answer {
  k: number;
  causes: [string, string[]][];
  thrown: unknown[];
  seen: string[];
  edges: string[];
  said: string;
  ms: number;
}

/** Every piece run by `n` processes, and what they found put together. A process that dies fails the exploration. */
export async function exploreAll(n = Math.max(1, Math.min(4, cpus().length))): Promise<Found> {
  const found: Found = { causes: new Map(), thrown: [], seen: new Set(), edges: new Set() };
  const answers: Answer[] = [];
  let next = 0;
  // (what each process does and since when, said every 5 min for one that has been at it as long: a hang names its piece, or the process
  //  that waits for one — 30 Dec 2026, on the CI, 45 min without a word, the same commit fine beside it)
  const at = new Map<number, [string, number]>();
  const watch = setInterval(() => {
    for (const [who, [what, t0]] of at)
      if (performance.now() - t0 > SLOW_MS)
        console.log(
          `  process ${who}: ${what} for ${((performance.now() - t0) / 1000).toFixed(0)} s (${answers.length}/${PIECES.length} answered)`,
        );
  }, SLOW_MS);
  await Promise.all(
    Array.from({ length: n }, async (_, who) => {
      at.set(who, ["not ready", performance.now()]);
      const p = Bun.spawn(["bun", import.meta.path], {
        // (what `bun test` sets for its files)
        env: { ...process.env, NODE_ENV: "test", TZ: process.env.TZ ?? "Etc/UTC" },
        stdio: ["ignore", "inherit", "inherit"],
        ipc(message: Answer | "ready", child) {
          if (message !== "ready") answers.push(message);
          const k = next < PIECES.length ? next++ : -1;
          at.set(who, [PIECES[k]?.id ?? "told to end", performance.now()]);
          child.send(k);
        },
      });
      const code = await p.exited;
      at.delete(who);
      if (code) throw new Error(`a process of the exploration ended with ${code}`);
    }),
  ).finally(() => clearInterval(watch));
  if (answers.length !== PIECES.length) throw new Error(`${answers.length} pieces of ${PIECES.length} answered`);
  for (const a of answers.sort((x, y) => x.k - y.k)) {
    console.log(a.said);
    // (the first path kept, in the pieces' order: the same as one after the other)
    for (const [k, path] of a.causes) if (!found.causes.has(k)) found.causes.set(k, path);
    found.thrown.push(...a.thrown);
    for (const s of a.seen) found.seen.add(s);
    for (const e of a.edges) found.edges.add(e);
  }
  if (process.env.EXPLORE_TIMES)
    for (const a of answers.sort((x, y) => y.ms - x.ms)) console.log(`  ${(a.ms / 1000).toFixed(1)} s ${PIECES[a.k]!.id}`);
  return found;
}

/** One of its processes: a piece at a time, as it is told, until there is none. */
async function answer() {
  const send = (m: Answer | "ready") => process.send!(m);
  const log = console.log;
  if (!((await loadEdwardsData()) > 0)) throw new Error("Edwards' fields are not loaded");
  // (the test stopped: nobody to answer to)
  process.on("disconnect", () => process.exit(1));
  process.on("message", (k: number) => {
    if (k < 0) process.exit(0);
    const said: string[] = [];
    console.log = (...a: unknown[]) => void said.push(a.join(" "));
    machineSeen.clear();
    guidanceEdges.clear();
    const causes = new Map<string, string[]>();
    const t0 = performance.now();
    const thrown = PIECES[k]!.run(causes);
    console.log = log;
    send({
      k,
      causes: [...causes],
      thrown,
      seen: [...machineSeen],
      edges: [...guidanceEdges],
      said: said.join("\n"),
      ms: performance.now() - t0,
    });
  });
  send("ready");
}
if (import.meta.main) void answer();
