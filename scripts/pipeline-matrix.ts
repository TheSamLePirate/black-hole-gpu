// PLAN-REGLAGES-MACHINES A2 — the pipeline's matrix: the measures of tests/e2e/probes/pipeline-matrix.e2e.test.ts (one JSON per machine
// and day, docs/progress/pipeline-matrix/<machine>/matrix-<day>.json) joined to the passes' sites read in the code
// (scripts/pipeline-inventory.ts --json, the profiler's labels with their file and line), written into docs/GRAPHICS-PIPELINE.md
// (annexe C, between its markers).
//
//   bun scripts/pipeline-matrix.ts            the matrix, as text (the latest file of each machine)
//   bun scripts/pipeline-matrix.ts --write    regenerate the annex
//   bun scripts/pipeline-matrix.ts --check    every measured pass found in the code (a label the inventory knows), the annex up to date
//   bun scripts/pipeline-matrix.ts --json     the joined matrix, machine-readable
//
// No browser, no GPU: it reads what the e2e measured. A measure keeps its machine, date and commit; an older file of the same
// machine stays on disk (the history), the annex shows the latest.
import { Glob } from "bun";

const ROOT = new URL("..", import.meta.url).pathname;
const DOC = `${ROOT}docs/GRAPHICS-PIPELINE.md`;
// (MATRIX_ROOT + MATRIX_DIR: another set of files read instead — a trial run's, kept outside the repository)
const DIR = process.env.MATRIX_DIR ?? "docs/progress/pipeline-matrix";
const DATA_ROOT = process.env.MATRIX_ROOT ?? ROOT;
const BEGIN = "<!-- pipeline-matrix:begin (bun scripts/pipeline-matrix.ts --write) -->";
const END = "<!-- pipeline-matrix:end -->";
const args = new Set(process.argv.slice(2));

interface Pass {
  label: string;
  ms: number;
  n: number;
}
interface Env {
  id: string;
  code: string;
  label: string;
  missing: string[];
  attitude?: { pitchDeg: number; bankDeg: number; altSea: number } | null;
  frame: { gpuP50: number; gpuP95: number; ivP50: number; ivP95: number; n: number };
  passes: Pass[];
  vram: { totalMiB: number; top: { label: string; count: number; mib: number }[] } | null;
  compiles: { count: number; cold: number; seconds: number };
  pipelines: { pipelines: number; shaders: number; shaderKiB: number; ms: number } | null;
  canvas: [number, number];
}
export interface MatrixFile {
  machine: string;
  commit: string;
  at: string;
  frames: number;
  /** the machine's thermal line at the start and the end (scripts/thermal.ts) */
  thermal?: [string, string];
  /** a note on the run, written after it (its conditions) */
  note?: string;
  envs: Env[];
}
interface Site {
  label: string;
  file: string;
  line: number;
}

/** the latest file of each machine */
export async function latest(root = ROOT): Promise<{ path: string; m: MatrixFile }[]> {
  const by = new Map<string, string>();
  for await (const f of new Glob(`${DIR}/*/matrix-*.json`).scan(root)) {
    const machine = f.split("/").at(-2)!;
    const prev = by.get(machine);
    if (!prev || f > prev) by.set(machine, f);
  }
  const out: { path: string; m: MatrixFile }[] = [];
  for (const [, path] of [...by].sort()) out.push({ path, m: (await Bun.file(`${root}${path}`).json()) as MatrixFile });
  return out;
}

/** the profiler's labels read in the code (the static inventory) */
function sites(): { labels: Site[]; dynamic: Site[] } {
  const p = Bun.spawnSync(["bun", "scripts/pipeline-inventory.ts", "--json"], { cwd: ROOT, stderr: "pipe" });
  const j = JSON.parse(p.stdout.toString()) as { labels: Site[]; dynamic: Site[] };
  return { labels: j.labels, dynamic: j.dynamic };
}

/** the code's lines that time a pass by a literal the inventory does not read as the label (a conditional's branch:
 *  `prof.pass(lite ? "earth raster: left pixels" : "earth shade (raster)")`) — read once */
let passLines: { file: string; line: number; text: string }[] | null = null;
function literalSite(label: string): Site | null {
  if (!passLines) {
    passLines = [];
    for (const f of new Glob("src/**/*.ts").scanSync(ROOT)) {
      const lines = require("node:fs").readFileSync(`${ROOT}${f}`, "utf8").split("\n") as string[];
      lines.forEach((text, i) => {
        // (and the passes timed through a callback the renderer hands — terrain-raster.ts `o.profile("sea surface", …)`)
        if (text.includes("prof.pass(") || /\b(?:compute)?[pP]rofile\(/.test(text)) passLines!.push({ file: f, line: i + 1, text });
      });
    }
  }
  const hit = passLines.find((l) => l.text.includes(JSON.stringify(label)));
  return hit ? { label, file: hit.file, line: hit.line } : null;
}

/** a measured label's site: exactly, or a label that begins like it (« trace (converging) », « earth water: tiles · … »), or the literal
 *  found on a line that times a pass */
export function siteOf(label: string, known: Site[]): Site | null {
  const exact = known.find((s) => s.label === label);
  if (exact) return exact;
  const literal = literalSite(label);
  if (literal) return literal;
  const stem = (x: string) =>
    x
      .replace(/ …$/, "")
      .replace(/\s*\(.*\)$/, "")
      .split(" · ")[0]!
      .trim();
  return known.find((s) => stem(s.label) === stem(label)) ?? known.find((s) => label.startsWith(stem(s.label))) ?? null;
}

const fmt = (x: number) => (x >= 10 ? x.toFixed(1) : x.toFixed(2));

const lines = new Map<string, string[]>();
/** a site's pass kind, read beside its label in the code: « calcul » (its time is its own), « rendu » (on Apple an interval that
 *  overlaps the other render passes'), « ? » (the label passed on to a helper) */
export function passKind(s: Site | null, root = ROOT): "calcul" | "rendu" | "?" {
  if (!s) return "?";
  let src = lines.get(s.file);
  if (!src) {
    try {
      src = require("node:fs").readFileSync(`${root}${s.file}`, "utf8").split("\n") as string[];
    } catch {
      src = [];
    }
    lines.set(s.file, src);
  }
  const near = src.slice(Math.max(0, s.line - 4), s.line + 3).join("\n");
  return /beginComputePass/.test(near) ? "calcul" : /beginRenderPass/.test(near) ? "rendu" : "?";
}

export function markdown(files: { path: string; m: MatrixFile }[], known: Site[]): string {
  const o: string[] = [];
  if (!files.length) return "_Aucune mesure encore (lancer l'e2e `pipeline-matrix`)._";
  o.push(
    `_Généré par \`bun scripts/pipeline-matrix.ts --write\` depuis ${files.map((f) => `\`${f.path}\``).join(", ")}. Ne pas éditer à la main._`,
    "",
    "Chaque fichier : un passage de l'e2e `tests/e2e/probes/pipeline-matrix.e2e.test.ts` sur une machine. « GPU » : l'intervalle entre",
    "deux fins de frame sur le GPU, profileur coupé (`__bh.gpu.frames()`, ce que lit le gouverneur : le temps d'une frame quand le GPU",
    "est le goulot, pas son travail seul). « Images » : l'intervalle entre deux images neuves vu par la page. Puis chaque passe,",
    "profileur allumé (médiane). La colonne « sorte » est lue près du libellé dans le code : sur Apple, les passes de **rendu** se",
    "chevauchent et leur temps est un intervalle ; seuls les temps des passes de **calcul** leur sont propres. Mémoire : recensement",
    "des allocations vivantes (`#vram`).",
    "Compilations : celles que l'environnement a demandées depuis son réglage, dans l'état de cache de ce passage (à chaud sauf mention).",
    "",
  );
  for (const { m } of files) {
    o.push(`#### C.${m.machine} — ${m.machine}, ${m.at.slice(0, 16).replace("T", " ")} UTC, \`${m.commit}\`, ${m.frames} images`, "");
    if (m.thermal) o.push(`État thermique : au début ${m.thermal[0] || "?"} ; à la fin ${m.thermal[1] || "?"}.`, "");
    if (m.note) o.push(`Note : ${m.note}`, "");
    o.push(
      "| environnement | code | GPU p50 / p95 [ms] | images p50 / p95 [ms] | mémoire [MiB] | compilations (froides, s) | pipelines créés | manque |",
    );
    o.push("|---|---|---|---|---|---|---|---|");
    for (const e of m.envs)
      o.push(
        `| ${e.id} — ${e.label}${e.attitude ? ` (assiette ${e.attitude.pitchDeg}°, ${e.attitude.altSea} m)` : ""} | ${e.code} | ${fmt(e.frame.gpuP50)} / ${fmt(e.frame.gpuP95)} | ${fmt(e.frame.ivP50)} / ${fmt(e.frame.ivP95)} | ${e.vram?.totalMiB ?? "—"} | ${e.compiles.count} (${e.compiles.cold}, ${e.compiles.seconds}) | ${e.pipelines?.pipelines ?? "—"} | ${e.missing.join("; ") || "—"} |`,
      );
    o.push("");
    // the passes × environments
    const labels = new Map<string, number>();
    for (const e of m.envs) for (const p of e.passes) labels.set(p.label, Math.max(labels.get(p.label) ?? 0, p.ms));
    const rows = [...labels].filter(([, ms]) => ms >= 0.05).sort((a, b) => b[1] - a[1]);
    o.push(`| passe | sorte | site (AST) | ${m.envs.map((e) => e.id).join(" | ")} |`);
    o.push(`|---|---|---|${m.envs.map(() => "---:").join("|")}|`);
    for (const [label] of rows) {
      const s = siteOf(label, known);
      const cells = m.envs.map((e) => {
        const p = e.passes.find((x) => x.label === label);
        return p ? fmt(p.ms) : "";
      });
      o.push(`| \`${label}\` | ${passKind(s)} | ${s ? `\`${s.file}:${s.line}\`` : "**?**"} | ${cells.join(" | ")} |`);
    }
    o.push("");
    o.push("Mémoire, les plus gros créateurs par environnement :", "");
    for (const e of m.envs)
      if (e.vram)
        o.push(
          `- **${e.id}** (${e.vram.totalMiB} MiB) : ${e.vram.top
            .slice(0, 8)
            // (an unlabelled texture's caller — a bundle's stack line — left out; « · gpu »: written by the GPU)
            .map((t) => `${t.label.replace(/ @at .*?\)(?= · |$)/, "").replace(/ · gpu$/, " (écrite par le GPU)")} ${t.mib}`)
            .join(" · ")}`,
        );
    o.push("");
  }
  return o.join("\n").trimEnd();
}

if (import.meta.main) {
  const files = await latest(DATA_ROOT);
  const { labels, dynamic } = sites();
  const known = [...labels, ...dynamic];
  if (args.has("--json")) {
    console.log(
      JSON.stringify(
        files.map(({ path, m }) => ({
          path,
          ...m,
          envs: m.envs.map((e) => ({ ...e, passes: e.passes.map((p) => ({ ...p, site: siteOf(p.label, known) })) })),
        })),
        null,
        1,
      ),
    );
  } else if (args.has("--check")) {
    const unknown: string[] = [];
    for (const { path, m } of files)
      for (const e of m.envs) for (const p of e.passes) if (!siteOf(p.label, known)) unknown.push(`${path} · ${e.id} · « ${p.label} »`);
    const doc = await Bun.file(DOC).text();
    const a = doc.indexOf(BEGIN),
      b = doc.indexOf(END);
    const stale = a < 0 || b < a || doc.slice(a + BEGIN.length, b).trim() !== markdown(files, known).trim();
    if (unknown.length) {
      console.log(`${unknown.length} passe(s) mesurée(s) sans site dans le code :`);
      for (const u of [...new Set(unknown)].slice(0, 40)) console.log(`  - ${u}`);
    }
    if (stale) console.log("l'annexe C de docs/GRAPHICS-PIPELINE.md n'est pas à jour : bun scripts/pipeline-matrix.ts --write");
    if (unknown.length || stale) process.exit(1);
    console.log(`matrice : ${files.length} machine(s), chaque passe mesurée a son site dans le code, l'annexe C est à jour.`);
  } else if (args.has("--write")) {
    const doc = await Bun.file(DOC).text();
    const a = doc.indexOf(BEGIN),
      b = doc.indexOf(END);
    if (a < 0 || b < a) throw new Error(`markers not found in docs/GRAPHICS-PIPELINE.md`);
    await Bun.write(DOC, `${doc.slice(0, a + BEGIN.length)}\n\n${markdown(files, known)}\n\n${doc.slice(b)}`);
    console.log(`annexe C regenerated (${files.length} machine(s))`);
  } else console.log(markdown(files, known));
}
