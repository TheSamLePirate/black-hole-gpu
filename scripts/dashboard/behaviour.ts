// The behaviour's proofs for the dashboard's « Proofs & Graphs » view (`/api/proofs/behaviour`): what proves the game — the
// explorers of tests/verify/ on the real code (src/verify/explorers.ts, their last result kept by scripts/explore.ts in
// docs/progress/verification/explore-last.json), those the working tree's change touches, the machines' and the interface's
// coverage, the dated baselines held to a ratchet, and the e2e contracts of the real page. Read from files at each call (a few
// milliseconds): never stale after a run.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { changedFiles, estimateOf, type ExploreLast, type FileResult, importsOf, readLast } from "../explore";
import { EXPLORERS, impactedExplorers } from "../../src/verify/explorers";

const ROOT = resolve(import.meta.dir, "../..");
const VERIFY = join(ROOT, "tests/verify");
const PROGRESS = join(ROOT, "docs/progress/verification");

export interface ExplorerRow {
  file: string;
  name: string;
  title: string;
  lot: string;
  guards: string[];
  /** what it explores, in its header's first paragraph */
  about: string;
  /** the invariants it judges by: those its header describes, then the other ids it names */
  invariants: { id: string; desc: string }[];
  last: FileResult | null;
  /** the working tree's change touches it */
  impacted: boolean;
  /** what makes its last result old: the files touching it changed since it ran, or another commit (empty: it holds now) */
  staleBy: string[];
}
export interface CoverageRow {
  id: string;
  label: string;
  walked: number;
  total: number;
  holes: { id: string; why?: string; from?: string; to?: string }[];
  /** the explorer that holds it, and whether its last run passed */
  heldBy: string;
  held: boolean | null;
}
export interface BaselineRow {
  name: string;
  file: string;
  items: string[];
}
export interface ContractRow {
  id: string;
  label: string;
  /** what its report says, in a line */
  detail: string;
  ok: boolean | null;
  at: number | null;
}
/** A declared machine (or the interface's graph) drawn for the view: its edges coloured by what holds them. */
export interface MachineGraph {
  id: string;
  label: string;
  text: string;
  states: number;
  edges: number;
  holes: number;
  heldBy: string;
  mermaid: string;
  /** the coverage this graph counts in (a graph cut in parts: each part points to the whole's) */
  coverage: string;
  /** a group of graphs it belongs to (the interface's parts) */
  group?: string;
  /** its states in order and its arrows (a pair's events together): the matrix view of a dense machine */
  names: string[];
  pairs: { from: string; to: string; events: string[]; hole: boolean }[];
}
export interface BehaviourSnap {
  at: string;
  /** the working tree's commit: a result of another one is of an older code */
  head: string;
  full: ExploreLast["full"];
  explorers: ExplorerRow[];
  impact: { changed: string[]; files: string[]; estimate: number };
  estimateAll: number;
  coverage: CoverageRow[];
  graphs: MachineGraph[];
  baselines: BaselineRow[];
  contracts: ContractRow[];
}

const read = (p: string) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
};
const json = <T>(p: string): T | null => {
  try {
    return JSON.parse(readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
};
const mtime = (p: string) => (existsSync(p) ? statSync(p).mtimeMs : null);

/** The invariants a test file names: its quoted ids (« FORM-2:CLEAR », « RDOCK-1:AGREE », « DOCK-GUARD »…). */
export function invariantsOf(text: string): string[] {
  const out = new Set<string>();
  const re = /"([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+(?::[A-Z0-9-]+)?)"/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const id = m[1]!;
    // (not an invariant: a header's word, a key's name)
    if (/^(UI-STATE|E2E-|KERR-)/.test(id)) continue;
    out.add(id);
  }
  return [...out].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

/** An explorer's header: its first paragraph (what it explores) and the invariants it describes (`//   FORM-1  …`,
 *  `//   PCD-KEYS — …`, `//   - CREW-1…5 below: …`), their continuation lines joined. */
export function headerOf(text: string): { about: string; docs: { id: string; desc: string }[] } {
  const lines = text.split("\n");
  let i = lines.findIndex((l) => l.startsWith("// ") && !/^\/\/ \(/.test(l));
  const about: string[] = [];
  const docs: { id: string; desc: string }[] = [];
  if (i < 0) return { about: "", docs };
  const head = /^\/\/\s+(?:-\s+)?([A-Z][A-Z0-9]*-[A-Z0-9]+(?:[-:…][A-Z0-9]+)*)(?:\s*—\s*|\s{2,}|:\s+)(.*)$/;
  let inDocs = false;
  for (; i < lines.length && lines[i]!.startsWith("//"); i++) {
    const l = lines[i]!;
    const m = head.exec(l);
    if (m) {
      inDocs = true;
      docs.push({ id: m[1]!, desc: m[2]!.trim() });
      continue;
    }
    const body = l.replace(/^\/\/\s?/, "");
    if (!body.trim()) {
      if (inDocs || about.length) inDocs = false;
      if (about.length && !docs.length) about.push("\n");
      continue;
    }
    if (inDocs && /^\/\/\s{4,}/.test(l) && docs.length) {
      docs[docs.length - 1]!.desc += ` ${body.trim()}`;
      continue;
    }
    inDocs = false;
    if (!docs.length && !about.includes("\n")) about.push(body.trim());
  }
  return {
    about: about
      .filter((x) => x !== "\n")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim(),
    docs,
  };
}

/** The invariants declared as data (`id: "FLT-1:ONE-GUIDANCE", text: "…"` — src/verify/flight-invariants.ts and the like). */
export function declaredInvariants(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/id:\s*"([A-Z][A-Z0-9]*-[A-Z0-9:-]+)",\s*text:\s*"((?:[^"\\]|\\.)+)"/g)) out.set(m[1]!, m[2]!);
  return out;
}

/** What a test file says of an invariant where it checks it: `// MODE-1: a change accepted goes where asked`. */
export function commentFor(text: string, id: string): string {
  const base = id.split(":")[0]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`//\\s*\\(?${base}(?::[A-Z0-9-]+)?\\s*[:—]\\s*([^\\n]+)`).exec(text);
  return m ? m[1]!.replace(/\)\s*$/, "").trim() : "";
}

/** The dated baselines of tests/verify/ — `KNOWN_…` and `…_HOLES` lists —: their entries (string literals). */
export function baselinesOf(file: string, text: string): BaselineRow[] {
  const out: BaselineRow[] = [];
  const re = /(?:const|export const)\s+((?:KNOWN_[A-Z_]+)|(?:[A-Z_]+_HOLES))\b[^=]*=\s*(?:new Set\(\s*)?\[([\s\S]*?)\]/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const items = [...m[2]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
    out.push({ name: m[1]!, file, items });
  }
  return out;
}

type Edge = { from: string; event: string; to: string };
interface MachineInfo {
  id: string;
  label: string;
  text: string;
  states: readonly string[];
  initial: string;
  edges: Edge[];
  total: number;
  heldBy: string;
  holes?: readonly string[];
}
let machines: MachineInfo[] | null = null;
async function machineTotals(): Promise<MachineInfo[]> {
  if (machines) return machines;
  const out: MachineInfo[] = [];
  // (each machine's edges as the code declares them: imported once, lazily — the guidance's pulls the controller's table in)
  try {
    const { ESCAPE_MACHINE: m } = await import("../../src/verify/machines/escape");
    const edges = m.edges();
    out.push({
      id: "escape",
      label: "La touche Escape",
      text: m.text,
      states: m.states,
      initial: m.initial,
      edges,
      total: edges.length,
      heldBy: "ui-escape.test.ts",
    });
  } catch {}
  try {
    const { MODE_MACHINE: m } = await import("../../src/verify/machines/modes");
    const edges = m.edges();
    out.push({
      id: "modes",
      label: "Les modes de jeu",
      text: m.text,
      states: m.states,
      initial: m.initial,
      edges,
      total: edges.length,
      heldBy: "modes-explore.test.ts",
    });
  } catch {}
  try {
    const { GUIDANCE_MACHINE: m } = await import("../../src/verify/machines/guidance");
    const { GUIDANCE_HOLES } = await import("../../tests/verify/coverage-baseline");
    const edges = m.edges();
    out.push({
      id: "guidance",
      label: "Le guidage des avions",
      text: m.text,
      states: m.states,
      initial: m.initial,
      edges,
      total: edges.length,
      heldBy: "flight-explore.test.ts",
      holes: GUIDANCE_HOLES,
    });
  } catch {}
  try {
    const { A320_PHASES: m } = await import("../../src/verify/machines/a320-phases");
    const edges = m.edges().filter((e) => e.from !== e.to);
    out.push({
      id: "a320-phases",
      label: "Les phases de l'A320 (changements de phase)",
      text: m.text,
      states: m.states,
      initial: m.initial,
      edges,
      total: edges.length,
      heldBy: "a320-phases-explore.test.ts",
    });
  } catch {}
  machines = out;
  return out;
}

export async function behaviourSnapshot(stats?: Map<string, { last?: { status: "pass" | "fail"; at: number } }>): Promise<BehaviourSnap> {
  const last = readLast();
  const changed = changedFiles(null);
  const impacted = new Set(impactedExplorers(changed, importsOf).map((e) => e.file));
  // (each changed file, when it changed and the explorers it touches: a result older than one of them is old)
  const touches = changed.map((f) => ({
    f,
    at: mtime(join(ROOT, f)) ?? Date.now(),
    who: new Set(impactedExplorers([f], importsOf).map((e) => e.file)),
  }));
  const staleBy = (file: string, r: FileResult | undefined): string[] => {
    if (!r) return [];
    const base = r.rev.replace(/\+changes$/, "");
    if (head && base !== head) return [`commit ${base} (HEAD ${head})`];
    const ran = Date.parse(r.at);
    return touches.filter((t) => t.who.has(file) && t.at > ran).map((t) => t.f);
  };
  const head = Bun.spawnSync(["git", "rev-parse", "--short=9", "HEAD"], { cwd: ROOT }).stdout.toString().trim();
  const declared = new Map<string, string>();
  for (const dir of [join(ROOT, "src/verify"), VERIFY])
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts")))
      for (const [k, v] of declaredInvariants(read(join(dir, f)))) declared.set(k, v);
  // (an id described by another explorer's header — mission-kinds' MSN-1 is mission-explore's —, or a bare FLT-3 by its full id)
  const byBase = new Map<string, string>();
  for (const e of EXPLORERS) for (const d of headerOf(read(join(VERIFY, e.file))).docs) byBase.set(d.id.split(":")[0]!, d.desc);
  for (const [k, v] of declared) if (!byBase.has(k.split(":")[0]!)) byBase.set(k.split(":")[0]!, v);
  const explorers: ExplorerRow[] = EXPLORERS.map((e) => {
    const text = read(join(VERIFY, e.file));
    const { about, docs } = headerOf(text);
    const base = (id: string) => id.split(":")[0]!;
    const documented = new Set(docs.map((d) => base(d.id)));
    const all = invariantsOf(text);
    const named = all.filter(
      (id) =>
        !documented.has(base(id)) && !docs.some((d) => d.id === id) && !(!id.includes(":") && all.some((x) => x.startsWith(`${id}:`))),
    );
    return {
      file: e.file,
      name: e.file.replace(/\.test\.ts$/, ""),
      title: e.title,
      lot: e.lot,
      guards: e.guards,
      about,
      invariants: [...docs, ...named.map((id) => ({ id, desc: declared.get(id) || commentFor(text, id) || byBase.get(base(id)) || "" }))],
      last: last.files[e.file] ?? null,
      impacted: impacted.has(e.file),
      staleBy: staleBy(e.file, last.files[e.file]),
    };
  });
  const passed = (file: string) => (last.files[file] ? last.files[file]!.failures === 0 : null);

  // the coverage: the machines (their holes in the baseline, the rest held by their explorer's last run), the interface's walk
  const coverage: CoverageRow[] = (await machineTotals()).map((m) => ({
    id: m.id,
    label: m.label,
    total: m.total,
    walked: m.total - (m.holes?.length ?? 0),
    holes: (m.holes ?? []).map((id) => ({ id })),
    heldBy: m.heldBy,
    held: passed(m.heldBy),
  }));
  const walk = json<{ walks: { id: string; shown: boolean; why?: string }[] }>(join(PROGRESS, "ui-walk.json"));
  if (walk)
    coverage.push({
      id: "ui-walk",
      label: "Les transitions de l'interface (vrais déclencheurs)",
      total: walk.walks.length,
      walked: walk.walks.filter((w) => w.shown).length,
      holes: walk.walks
        .filter((w) => !w.shown)
        .map((w) => ({ id: w.id, why: w.why, from: (w as unknown as Edge).from, to: (w as unknown as Edge).to })),
      heldBy: "ui-walk-coverage.test.ts",
      held: passed("ui-walk-coverage.test.ts"),
    });

  // the graphs: each machine's states and edges (a pair's events on one arrow), held edges plain, holes dashed and red
  const sid = (s: string) => `s_${s.replace(/[^A-Za-z0-9_]/g, "_")}`;
  const lbl = (s: string) => s.replace(/"/g, "'");
  const graphOf = (
    id: string,
    label: string,
    text: string,
    states: readonly string[],
    initial: string | null,
    edges: (Edge & { hole?: boolean })[],
    heldBy: string,
  ): MachineGraph => {
    const pairs = new Map<string, { from: string; to: string; events: string[]; hole: boolean }>();
    for (const e of edges) {
      if (e.from === e.to) continue;
      const k = `${e.from}|${e.to}`;
      const p = pairs.get(k) ?? { from: e.from, to: e.to, events: [], hole: false };
      if (!p.events.includes(e.event)) p.events.push(e.event);
      p.hole ||= !!e.hole;
      pairs.set(k, p);
    }
    const lines = ["flowchart LR"];
    if (initial) lines.push(`  start(( )):::start --> ${sid(initial)}`);
    for (const s of states) lines.push(`  ${sid(s)}["${lbl(s)}"]`);
    const styles: string[] = [];
    let i = 0;
    for (const p of pairs.values()) {
      const ev = p.events.length > 3 ? `${p.events.slice(0, 2).join(", ")} +${p.events.length - 2}` : p.events.join(", ");
      lines.push(`  ${sid(p.from)} ${p.hole ? "-.->" : "-->"}|"${lbl(ev)}"| ${sid(p.to)}`);
      if (p.hole) styles.push(`  linkStyle ${i + (initial ? 1 : 0)} stroke:#f85149,stroke-width:2px,stroke-dasharray:5 4`);
      i++;
    }
    const holed = new Set([...pairs.values()].filter((p) => p.hole).flatMap((p) => [p.from, p.to]));
    lines.push("  classDef start fill:#8b949e,stroke:#8b949e");
    lines.push("  classDef held stroke:#3fb950,stroke-width:2px");
    lines.push("  classDef hole stroke:#f85149,stroke-width:2px,stroke-dasharray:4 3");
    const ok = states.filter((s) => !holed.has(s));
    if (ok.length) lines.push(`  class ${ok.map(sid).join(",")} held`);
    if (holed.size) lines.push(`  class ${[...holed].map(sid).join(",")} hole`);
    lines.push(...styles);
    return {
      id,
      label,
      text,
      states: states.length,
      edges: edges.length,
      holes: edges.filter((e) => e.hole).length,
      heldBy,
      mermaid: lines.join("\n"),
      coverage: id,
      names: [...states],
      pairs: [...pairs.values()],
    };
  };
  const graphs: MachineGraph[] = (await machineTotals()).map((m) => {
    const holes = new Set(m.holes ?? []);
    const edges = m.edges.map((e) => ({
      ...e,
      hole: holes.has(`${e.from}|${e.event}|${e.to}`) || holes.has(`${e.from} --${e.event}--> ${e.to}`),
    }));
    return graphOf(m.id, m.label, m.text, m.states, m.initial, edges, m.heldBy);
  });
  if (walk) {
    // (a star — the game opens 27 surfaces — reads in parts: one per screen it starts from, the small ones together)
    const all = walk.walks.map((w) => {
      const x = w as unknown as { from: string; to: string; trigger: string; shown: boolean };
      return { from: x.from, to: x.to, event: x.trigger, hole: !x.shown };
    });
    const parts: [string, string, (from: string) => boolean][] = [
      ["ui-walk", "depuis le jeu", (f) => f === "game"],
      ["ui-walk-title", "depuis le titre", (f) => f === "title" || f === "intro"],
      ["ui-walk-wheel", "depuis la roue radiale", (f) => f === "radial-wheel"],
      ["ui-walk-pause", "depuis la pause et les panneaux", (f) => !["game", "title", "intro", "radial-wheel"].includes(f)],
    ];
    for (const [id, part, keep] of parts) {
      const edges = all.filter((e) => keep(e.from));
      if (!edges.length) continue;
      const states = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
      const g = graphOf(
        id,
        `L'interface ${part}`,
        "Le graphe de l'interface (src/ui/graph/current.ts) : chaque transition tirée dans la vraie page par son bouton ou sa touche (e2e ui-walk). En rouge pointillé : celles que la marche ne tire pas, au cliquet (UI_WALK_HOLES), avec leur raison.",
        states,
        null,
        edges,
        "ui-walk-coverage.test.ts",
      );
      graphs.push({ ...g, coverage: "ui-walk", group: "L'interface, par ses vrais déclencheurs" });
    }
  }

  const baselines = readdirSync(VERIFY)
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) => baselinesOf(f, read(join(VERIFY, f))));

  // the e2e contracts of the real page: their committed reports, and each file's last result in the history
  const lastOf = (name: string) => {
    for (const [k, v] of stats ?? []) if (k.replace(/\.e2e\.test\.ts$/, "").endsWith(name) && v.last) return v.last;
    return null;
  };
  const contract = (id: string, label: string, report: string, detail: (r: unknown) => [string, boolean]): ContractRow => {
    const p = join(PROGRESS, report);
    const r = json<unknown>(p);
    const l = lastOf(id);
    if (!r) return { id, label, detail: "aucun rapport gardé", ok: l ? l.status === "pass" : null, at: l?.at ?? null };
    const [d, ok] = detail(r);
    return { id, label, detail: d, ok: l ? l.status === "pass" && ok : ok, at: l?.at ?? mtime(p) };
  };
  const contracts: ContractRow[] = [
    contract("ui-explore", "Chaque surface de __bh.ui : ouverte, Escape réel, fermée ; paires ; modes", "ui-explore.json", (r) => {
      const x = r as { probes: { opened: boolean }[]; pairs: unknown[]; errors: unknown[] };
      return [
        `${x.probes.filter((p) => p.opened).length} surfaces, ${x.pairs.length} paires, ${x.errors.length} erreur(s) JS`,
        !x.errors.length,
      ];
    }),
    contract("ui-walk", "Les transitions de l'interface par leurs vrais déclencheurs", "ui-walk.json", (r) => {
      const x = r as { walks: { shown: boolean }[]; errors: unknown[] };
      return [`${x.walks.filter((w) => w.shown).length}/${x.walks.length} parcourues, ${x.errors.length} erreur(s) JS`, !x.errors.length];
    }),
    contract("settings-parity", "Chaque ligne des Paramètres : la touche, TARS, __bh, sur une valeur", "settings-parity.json", (r) => {
      const x = r as { rows: { disabled: boolean; issues: string[] }[]; errors: unknown[] };
      const probed = x.rows.filter((w) => !w.disabled).length;
      const bad = x.rows.filter((w) => w.issues.length).length;
      return [`${probed} lignes sondées, ${bad} écart(s), ${x.errors.length} erreur(s) JS`, !bad && !x.errors.length];
    }),
    contract("topbar-map", "La barre haute mesurée dans chaque état : ses entrées ouvrent et ferment", "topbar-map.json", (r) => {
      const x = r as { states: unknown[]; entries?: unknown[]; errors: unknown[]; date: string };
      return [`${x.states.length} états, ${x.entries?.length ?? 0} entrées, ${x.errors.length} erreur(s) JS · ${x.date}`, !x.errors.length];
    }),
    contract("topbar-states", "La barre haute : visible, atteignable, dans chaque famille d'états", "topbar-states.json", (r) => {
      const x = r as { states: unknown[]; errors: unknown[]; date: string };
      return [`${x.states.length} états, ${x.errors.length} erreur(s) JS · ${x.date}`, !x.errors.length];
    }),
    {
      ...contract("ui-graph-census", "Le recensement de l'interface dans Chrome (le test est le contrat)", "-", () => ["", true]),
      detail: "pas de rapport gardé : son verdict est celui de son dernier passage",
    },
  ];

  return {
    at: new Date().toISOString(),
    head,
    full: last.full,
    explorers,
    impact: {
      changed,
      files: [...impacted],
      estimate: estimateOf(
        EXPLORERS.filter((e) => impacted.has(e.file)),
        last,
      ),
    },
    estimateAll: estimateOf(EXPLORERS, last),
    coverage,
    graphs,
    baselines,
    contracts,
  };
}
