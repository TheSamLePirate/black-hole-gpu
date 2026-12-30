#!/usr/bin/env bun
/**
 * A plan of scripts/cloud-gpu/ rehearsed here before a rented machine is switched on: the same lines, each on this machine's server and a
 * new Chrome, the conditions between them left out so that every variant is compiled, drawn and pictured.
 *
 *   bun scripts/orbit-plan.ts [--plan scripts/cloud-gpu/orbite-plan.txt] [--step-s 4] [--only sans-air,…] [--out remote-results/orbit-plan]
 */
const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const OUT = arg("out", "remote-results/orbit-plan");
const lines = (await Bun.file(arg("plan", "scripts/cloud-gpu/orbite-plan.txt")).text())
  .split("\n")
  .filter((l) => /^\d+ bun scripts\/orbit-cdp/.test(l));
const played = new Set<string>();
let bad = 0;
for (const l of lines) {
  const a = l.split(" ").slice(3);
  const drop = (k: string) => {
    const i = a.indexOf(k);
    return i < 0 ? "" : a.splice(i, 2)[1]!;
  };
  drop("--unless"), drop("--if-kept"), drop("--step-s");
  const name = drop("--out").split("/").at(-1)!;
  if (
    !arg("only", "")
      .split(",")
      .some((n) => name.includes(n))
  )
    continue;
  // (the same variant twice: once is enough here)
  if (played.has(a.join(" "))) continue;
  played.add(a.join(" "));
  const out = `${OUT}/${name}`;
  const t0 = Date.now();
  const p = Bun.spawn(["bun", "scripts/orbit-cdp.ts", "--rehearse", ...a, "--gpu", "apple", "--step-s", arg("step-s", "4"), "--out", out], {
    stdout: "pipe",
    stderr: "inherit",
  });
  const words = await new Response(p.stdout).text();
  const code = await p.exited;
  const rows = (await Bun.file(`${out}/orbit.jsonl`).text())
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
  const ready = rows.find((r) => r.what === "compiled");
  const drawn = rows.filter((r) => r.images).at(-1);
  // (the old view, straight down: another one is another test)
  const down = Math.abs((drawn?.attitude?.[0] ?? 0) + 86.5) < 1;
  const traced = Object.entries((rows.find((r) => r.what === "passes")?.seen ?? {}) as Record<string, { run: number }>).find(([k]) =>
    k.startsWith("trace main"),
  );
  if (code || !down || !traced || ready?.failed?.length) bad++;
  console.log(
    `${name}: code ${code}, tracer ${traced ? `drawn ${traced[1].run} times` : "NOT DRAWN"}, ${drawn?.rate ?? "-"} images/s, ${down ? "straight down" : "ANOTHER VIEW"}, refused ${JSON.stringify(ready?.failed ?? "?")}, ${words.match(/A LOOP.*/)?.[0] ?? "no loop named"} (${((Date.now() - t0) / 1000).toFixed(0)} s) — ${words.trim().split("\n").at(-1)}`,
  );
}
console.log(bad ? `${bad} variants to look at` : "every variant compiled and drawn");
process.exit(bad ? 1 : 0);
