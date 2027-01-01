#!/usr/bin/env bun
/**
 * One try of the search of what hangs an NVIDIA card in low orbit (scripts/lib/orbit-search.ts decides which, from the tries before), on a
 * Chrome just started: called again and again, a new Chrome between two (scripts/cloud-gpu/orbite-recherche.txt), it ends by itself —
 * then the remedy tried twice, the counters in every loop, the old view and today's —; once all is done it leaves at once.
 *
 *   bun scripts/orbit-hunt.ts --state <folder> [--port 9222] [--url http://localhost:3078/] [--gpu nvidia] [--kernel-log <file>]
 *       [--rehearse [--pretend warp,normal | --pretend counters:heights | --pretend nothing]]
 *
 * --kernel-log: the machine's kernel messages, « Xid » counted before and after: the word on a card lost. --pretend: the card's word made
 * up — these pieces hang it — with everything else true: compiled, drawn, pictured. search.json: the tries; each one's own folder beside.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { GROUND, LOOPS, nextTry, type Tried, type Try } from "./lib/orbit-search";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const has = (k: string) => process.argv.includes(`--${k}`);
const DIR = arg("state", "remote-results/orbit-hunt");
mkdirSync(DIR, { recursive: true });
type Row = (Tried | (Try & { kept: null })) & {
  n: number;
  why: string;
  view: "down" | "own";
  seconds: number;
  said: string;
  remedy?: true;
};
const FILE = `${DIR}/search.json`;
const rows: Row[] = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : [];

const search = nextTry(rows.filter((r) => r.kept !== null && !r.remedy) as Tried[]);
let next: { try: Try; why: string; view: Row["view"]; remedy?: true };
if ("end" in search) {
  // (what the game could do of it, tried in the two views: the counters found, or all of them — the one thing that has kept the card)
  const counted = rows.some((r) => r.how === "counters" && !r.remedy) && search.culprit.length > 0;
  const remedy: Try = { how: "counters", in: counted ? search.culprit : Object.keys(LOOPS) };
  const done = rows.filter((r) => r.remedy && r.kept !== null);
  const view = (["own", "down", "own"] as const)[done.length];
  if (!view || done.some((r) => !r.kept)) {
    console.log(
      `DONE — ${search.end}: ${search.culprit.join(", ") || "no one"}; the remedy: ${done.map((r) => `${r.view} ${r.kept ? "kept" : "lost"}`).join(", ") || "not tried"}`,
    );
    process.exit(0);
  }
  console.log(`FOUND — ${search.end}: ${search.culprit.join(", ") || "no one"}`);
  next = { try: remedy, why: "the remedy", view, remedy: true };
} else next = { ...search, view: "down" };

const n = rows.length + 1;
const t = next.try;
const name = `${String(n).padStart(2, "0")}-${next.remedy ? "remedy-" : ""}${t.how}-${(t.how === "switches" ? t.cut.length : t.in.length) || "none"}`;
const words = t.how === "switches" ? `cut: ${t.cut.join(", ") || "nothing"}` : `counters in: ${t.in.join(", ")}`;
console.log(`TRY ${n} — ${next.why} — ${words}`);
const known = Object.values(LOOPS).flat();
const how =
  t.how === "switches"
    ? ["--switches", "--cut", t.cut.join(",") || "none"]
    : [
        "--guard",
        "--limit",
        "1000000",
        "--guard-in",
        JSON.stringify({ in: t.in.flatMap((f) => LOOPS[f]!), rest: t.in.includes("rest"), known }),
      ];
const pass = ["port", "url", "gpu", "step-s", "compile-s", "scene"].flatMap((k) => (arg(k, "") ? [`--${k}`, arg(k, "")] : []));
const cdp = [`${import.meta.dir}/orbit-cdp.ts`, `${import.meta.dir}/orbit-cdp.js`].find((f) => existsSync(f))!;
const xids = () =>
  existsSync(arg("kernel-log", "/nowhere")) ? (readFileSync(arg("kernel-log", ""), "utf8").match(/Xid/g)?.length ?? 0) : 0;
const before = xids();
const t0 = Date.now();
const p = Bun.spawn(
  [
    "bun",
    cdp,
    ...how,
    ...pass,
    ...(has("rehearse") ? ["--rehearse"] : []),
    ...(next.view === "own" ? ["--own-view"] : []),
    "--steps",
    "still",
    "--out",
    `${DIR}/${name}`,
  ],
  {
    stdout: "pipe",
    stderr: "inherit",
  },
);
const out = await new Response(p.stdout).text();
const code = await p.exited;
writeFileSync(`${DIR}/${name}/out.log`, out);
const said = out.trim().split("\n").at(-1)?.slice(0, 200) ?? "";
// (lost: the card's word, or a page that draws and answers no more; anything else — a game that does not start, a kernel refused — says
// nothing of the piece: tried again)
let kept: boolean | null =
  code === 0 ? true : xids() > before || /no new image|card lost|no answer|DevTools closed|page crashed/.test(said) ? false : null;
const lie = arg("pretend", "");
if (lie && kept) {
  const [way, list] = lie.includes(":") ? (lie.split(":") as [string, string]) : ["switches", lie];
  if (way === "counters") kept = t.how === "switches" ? true : list!.split(",").every((f) => t.in.includes(f));
  else kept = t.how === "counters" || t.cut.includes(GROUND) || list!.split(",").every((f) => t.cut.includes(f));
}
rows.push({
  ...t,
  kept,
  n,
  why: next.why,
  view: next.view,
  seconds: Math.round((Date.now() - t0) / 1000),
  said,
  ...(next.remedy ? { remedy: true as const } : {}),
} as Row);
writeFileSync(FILE, JSON.stringify(rows, null, 1));
console.log(
  `TRY ${n}: ${kept === null ? "NOTHING TRIED" : kept ? "the card KEPT" : "the card LOST"} (${rows.at(-1)!.seconds} s) — ${said}`,
);
