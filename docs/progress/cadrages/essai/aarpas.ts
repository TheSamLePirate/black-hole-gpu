// the 97 survivors of aar-law judged by the tests that already exist (not in its bench): aar.test.ts, aar-explore. Two copies.
const R = "/Users/olivierveinand/Documents/black-hole-gpu-carte-zoom";
const { DOMAINS, makeCopy } = await import(`${R}/scripts/mutate.ts`);
const { readFileSync, writeFileSync, appendFileSync, rmSync } = await import("node:fs");
const OUT = import.meta.dir + "/aarpas.jsonl";
const done = new Set(readFileSync(OUT, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).k));
const PAUSE = import.meta.dir + "/pause";
const d = DOMAINS.find((x: any) => x.id === "aar-law");
const read = (f: string) => readFileSync(`${R}/${f}`, "utf8");
const last = JSON.parse(read("docs/progress/verification/mutation-aar-law.json"));
const ms = d.mutants(read);
// (the same id twice on a line: taken in order)
const want = last.survivors.map((s: any) => s.id);
const todo: any[] = [];
const old: boolean[] = []; for (const m of ms) { const i = want.indexOf(m.id); if (i >= 0) { want.splice(i, 1); todo.unshift(m); old.unshift(true); } else { todo.push(m); old.push(false); } }
console.log(ms.length, "mutants,", todo.length, "survivors found again,", want.length, "lost");
const cmds = [["tests/verify/aar-steps-explore.test.ts"]];
let next = 0;
async function worker() {
  const dir = makeCopy(R);
  const run = async (f: string[]) => {
    let late = false; const p = Bun.spawn(["bun", "test", "--bail", ...f], { cwd: dir, stdout: "ignore", stderr: "ignore" });
    const k = setTimeout(() => { late = true; p.kill(); }, 900_000);
    const c = await p.exited; clearTimeout(k); return late ? 0 : c;
  };
  while (next < todo.length) {
    while (await Bun.file(PAUSE).exists()) await Bun.sleep(1000);
    const k = next++; const m = todo[k]!; if (done.has(k)) continue; const f = `${dir}/${m.file}`; const src = read(m.file);
    writeFileSync(f, src.slice(0, m.start) + m.after + src.slice(m.end));
    const t = Date.now(); let by = "";
    for (const c of cmds) if ((await run(c)) !== 0) { by = c[0]!; break; }
    writeFileSync(f, src);
    appendFileSync(OUT, JSON.stringify({ k, survivor: old[k], line: m.line, op: m.op, before: m.before.replace(/\s+/g, " ").slice(0, 80), by, s: (Date.now() - t) / 1000 }) + "\n");
  }
  rmSync(dir, { recursive: true, force: true });
}
await Promise.all([worker(), worker(), worker()]);
console.log("fini");
