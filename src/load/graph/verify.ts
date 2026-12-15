// The loadings' graph judged (docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md, VC3): its integrity, and LOAD-1…LOAD-7 against
// the sites the syntax tree finds. Pure: the graph, the sites and the settings' names in, the violations out. The ratchet
// (diffLoadBaseline): a violation of a baseline may disappear, none may appear.
import { CLASS_RANK, type InventorySite, type LoadClass, type LoadGraph, type LoadInvariantId } from "./schema";

export const ALL_LOAD_INVARIANTS: readonly LoadInvariantId[] = [
  "LOAD-0:GRAPH-INTEGRITY",
  "LOAD-1:INPUTS-HELD-ONLY-WHERE-DECLARED",
  "LOAD-2:BLIND-ONLY-WHERE-DECLARED",
  "LOAD-3:KEY-ANTICIPATED",
  "LOAD-4:NO-LATE-SYNC-PIPELINE",
  "LOAD-5:WAIT-STATE-EMITTED",
  "LOAD-6:SETTINGS-LABELLED",
  "LOAD-7:EVERY-SITE-MAPPED",
];

/** What a rule here judges — and what it does not: a class is declared, never observed here (VC5–VC7 observe it). */
export const LOAD_JUDGED: Readonly<Record<LoadInvariantId, string>> = {
  "LOAD-0:GRAPH-INTEGRITY": "ids unique, references resolved, classes and holds well formed",
  "LOAD-1:INPUTS-HELD-ONLY-WHERE-DECLARED":
    "each transition declared B names what holds the inputs; the veil's site is one of them (declared, ratchet)",
  "LOAD-2:BLIND-ONLY-WHERE-DECLARED": "the transitions declared A, cold or warm (declared, ratchet)",
  "LOAD-3:KEY-ANTICIPATED":
    "each bit of the kernels' key has an anticipation, or is in the ratchet; no transition declared I cold over an unanticipated bit",
  "LOAD-4:NO-LATE-SYNC-PIPELINE": "the synchronous pipelines outside a constructor, read in the syntax tree (ratchet)",
  "LOAD-5:WAIT-STATE-EMITTED": "no rule here: the runtime register (VC5) and the walks judge it",
  "LOAD-6:SETTINGS-LABELLED":
    "every setting featuresOf reads is labelled « recompile »; every labelled setting exists (the « reload » labels are declared, not derived)",
  "LOAD-7:EVERY-SITE-MAPPED": "every file, key bit, stage, anticipation and veil the syntax tree finds belongs to the graph",
};

export interface LoadViolation {
  id: string;
  invariant: LoadInvariantId;
  /** error: the graph is wrong and must be fixed; ratchet: a known gap, held by the baseline */
  severity: "error" | "ratchet";
  subject: string;
  detail: string;
}

export interface LoadReport {
  version: string;
  counts: { works: number; anticipations: number; transitions: number; sites: number };
  violations: LoadViolation[];
  byInvariant: Record<LoadInvariantId, LoadViolation[]>;
}

export interface LoadInputs {
  sites: readonly InventorySite[];
  /** every setting's name (src/settings.ts SETTING_KIND's keys) */
  settingNames: readonly string[];
  /** the settings Renderer.featuresOf reads (from its syntax tree) */
  featureSettings: readonly string[];
  /** the bit a key site sets (scripts/load-inventory.ts keyBit) */
  keyBit: (what: string) => string | null;
}

const CLASSES = new Set<LoadClass>(["I", "V", "A", "B"]);
const worse = (a: LoadClass, b: LoadClass) => (CLASS_RANK[a] >= CLASS_RANK[b] ? a : b);

export function verifyLoadGraph(graph: LoadGraph, inputs: LoadInputs): LoadReport {
  const violations: LoadViolation[] = [];
  const byInvariant = Object.fromEntries(ALL_LOAD_INVARIANTS.map((k) => [k, [] as LoadViolation[]])) as Record<
    LoadInvariantId,
    LoadViolation[]
  >;
  const push = (invariant: LoadInvariantId, severity: LoadViolation["severity"], id: string, subject: string, detail: string) => {
    if (violations.some((v) => v.id === id)) return;
    const v = { id, invariant, severity, subject, detail };
    violations.push(v);
    byInvariant[invariant].push(v);
  };
  const err = (inv: LoadInvariantId, id: string, subject: string, detail: string) => push(inv, "error", id, subject, detail);
  const gap = (inv: LoadInvariantId, id: string, subject: string, detail: string) => push(inv, "ratchet", id, subject, detail);

  // LOAD-0: integrity
  const ids = new Set<string>();
  for (const x of [...graph.works, ...graph.anticipations, ...graph.transitions]) {
    if (ids.has(x.id)) err("LOAD-0:GRAPH-INTEGRITY", `load0:dup:${x.id}`, x.id, `the id ${x.id} is given twice`);
    ids.add(x.id);
  }
  const works = new Map(graph.works.map((w) => [w.id, w]));
  const antic = new Map(graph.anticipations.map((a) => [a.id, a]));
  for (const a of graph.anticipations)
    for (const c of a.covers)
      if (!works.has(c)) err("LOAD-0:GRAPH-INTEGRITY", `load0:ref:${a.id}:${c}`, a.id, `${a.id} covers ${c}, which is no work`);
  for (const t of graph.transitions) {
    for (const w of t.works)
      if (!works.has(w)) err("LOAD-0:GRAPH-INTEGRITY", `load0:ref:${t.id}:${w}`, t.id, `${t.id} starts ${w}, which is no work`);
    for (const a of t.ahead)
      if (!antic.has(a))
        err("LOAD-0:GRAPH-INTEGRITY", `load0:ref:${t.id}:${a}`, t.id, `${t.id} is served by ${a}, which is no anticipation`);
    for (const c of [t.cold, t.warm])
      if (!CLASSES.has(c)) err("LOAD-0:GRAPH-INTEGRITY", `load0:class:${t.id}`, t.id, `${t.id} has the class « ${c} »`);
    if (CLASS_RANK[t.warm] > CLASS_RANK[t.cold])
      err("LOAD-0:GRAPH-INTEGRITY", `load0:warm-worse:${t.id}`, t.id, `${t.id} is declared worse warm (${t.warm}) than cold (${t.cold})`);
    const b = t.cold === "B" || t.warm === "B";
    if (b && !t.holds)
      err("LOAD-0:GRAPH-INTEGRITY", `load0:holds:${t.id}`, t.id, `${t.id} is declared B but names nothing that holds the inputs`);
    if (!b && t.holds)
      err("LOAD-0:GRAPH-INTEGRITY", `load0:holds-not-b:${t.id}`, t.id, `${t.id} names « ${t.holds} » but is not declared B`);
    if (t.veil && (t.cold !== "B" || t.warm !== "B"))
      err("LOAD-0:GRAPH-INTEGRITY", `load0:veil:${t.id}`, t.id, `${t.id} raises the veil but is not declared B cold and warm`);
  }
  for (const w of graph.works)
    if (w.family === "key" && !w.bits?.length && !w.keySites?.length && w.id !== "K22")
      err("LOAD-0:GRAPH-INTEGRITY", `load0:key-unanchored:${w.id}`, w.id, `${w.id} is a key work with no bit nor site`);

  // LOAD-1: inputs held only where declared
  for (const t of graph.transitions)
    if (t.cold === "B" || t.warm === "B")
      gap("LOAD-1:INPUTS-HELD-ONLY-WHERE-DECLARED", `load1:holds:${t.id}`, t.id, `${t.id} holds the inputs (${t.holds ?? "?"})`);
  const veils = inputs.sites.filter((s) => s.kind === "veil");
  if (veils.length && !graph.transitions.some((t) => t.veil))
    err("LOAD-1:INPUTS-HELD-ONLY-WHERE-DECLARED", "load1:veil-unowned", veils[0]!.file, "the code raises a veil no transition declares");

  // LOAD-2: blind only where declared
  for (const t of graph.transitions)
    for (const [when, c] of [
      ["cold", t.cold],
      ["warm", t.warm],
    ] as const)
      if (c === "A") gap("LOAD-2:BLIND-ONLY-WHERE-DECLARED", `load2:blind:${t.id}:${when}`, t.id, `${t.id} is declared blind ${when}`);

  // LOAD-3: the key anticipated
  const covered = new Set(graph.anticipations.flatMap((a) => a.covers));
  for (const w of graph.works)
    if (w.family === "key" && !covered.has(w.id))
      gap("LOAD-3:KEY-ANTICIPATED", `load3:unanticipated:${w.id}`, w.id, `nothing asks ${w.id} (${w.label}) ahead`);
  for (const t of graph.transitions) {
    const served = new Set(t.ahead.flatMap((a) => antic.get(a)?.covers ?? []));
    const bare = t.works.filter((w) => works.get(w)?.family === "key" && !served.has(w));
    if (bare.length && !t.veil && t.cold === "I")
      err(
        "LOAD-3:KEY-ANTICIPATED",
        `load3:optimistic:${t.id}`,
        t.id,
        `${t.id} is declared invisible cold, but nothing it asks ahead covers ${bare.join(", ")}`,
      );
  }

  // LOAD-4: no late synchronous pipeline
  for (const s of inputs.sites)
    if (s.kind === "pipeline" && !s.async && !s.atCreation)
      gap(
        "LOAD-4:NO-LATE-SYNC-PIPELINE",
        `load4:late-sync:${s.file}#${s.within}`,
        `${s.file}#${s.within}`,
        `a synchronous pipeline outside a constructor (${s.file}:${s.line})`,
      );

  // LOAD-6: the settings labelled
  const names = new Set(inputs.settingNames);
  const recompile = new Set(graph.settings.recompile);
  for (const k of [...graph.settings.recompile, ...graph.settings.reload])
    if (!names.has(k)) err("LOAD-6:SETTINGS-LABELLED", `load6:unknown:${k}`, k, `« ${k} » is labelled but is no setting`);
  for (const k of graph.settings.recompile)
    if (graph.settings.reload.includes(k)) err("LOAD-6:SETTINGS-LABELLED", `load6:both:${k}`, k, `« ${k} » is labelled twice`);
  for (const k of inputs.featureSettings)
    if (!recompile.has(k))
      err("LOAD-6:SETTINGS-LABELLED", `load6:unlabelled:${k}`, k, `featuresOf reads « ${k} »: it recompiles, and is not labelled so`);

  // LOAD-7: every site mapped
  const owned = new Set([...graph.works.flatMap((w) => w.files), ...graph.outOfJourney.map((o) => o.file)]);
  const bits = new Set(graph.works.flatMap((w) => w.bits ?? []));
  const keySites = graph.works.flatMap((w) => w.keySites ?? []);
  const stages = new Set(graph.works.flatMap((w) => w.stages ?? []));
  const prewarms = graph.anticipations.flatMap((a) => a.sites ?? []);
  for (const s of inputs.sites) {
    if (!owned.has(s.file))
      err("LOAD-7:EVERY-SITE-MAPPED", `load7:file:${s.file}`, s.file, `no work owns ${s.file} (a ${s.kind} at the line ${s.line})`);
    if (s.kind === "key") {
      const bit = inputs.keyBit(s.what);
      if (bit ? !bits.has(bit) : !keySites.some((k) => s.what.startsWith(k)))
        err("LOAD-7:EVERY-SITE-MAPPED", `load7:key:${bit ?? s.what}`, `${s.file}:${s.line}`, `no key work owns « ${s.what} »`);
    } else if (s.kind === "stage") {
      const id = /^(?:stage|track|fetch) ([\w-]+)$/.exec(s.what)?.[1];
      if (id && !stages.has(id))
        err("LOAD-7:EVERY-SITE-MAPPED", `load7:stage:${id}`, `${s.file}:${s.line}`, `no work owns the stage « ${id} »`);
    } else if (s.kind === "prewarm" && !prewarms.some((p) => s.what.startsWith(p)))
      err("LOAD-7:EVERY-SITE-MAPPED", `load7:prewarm:${s.what}`, `${s.file}:${s.line}`, `no anticipation owns « ${s.what} »`);
  }

  return {
    version: graph.version,
    counts: {
      works: graph.works.length,
      anticipations: graph.anticipations.length,
      transitions: graph.transitions.length,
      sites: inputs.sites.length,
    },
    violations,
    byInvariant,
  };
}

/** The worst class a transition is declared, cold or warm. */
export const worstClass = (t: { cold: LoadClass; warm: LoadClass }) => worse(t.cold, t.warm);

/** The ratchet: errors always fail; a ratchet violation fails unless its id is in the baseline; a baseline id no longer
 *  violated must leave the baseline. */
export function diffLoadBaseline(report: LoadReport, baselineIds: readonly string[]) {
  const base = new Set(baselineIds);
  const current = new Set(report.violations.map((v) => v.id));
  return {
    errors: report.violations.filter((v) => v.severity === "error"),
    newViolations: report.violations.filter((v) => v.severity === "ratchet" && !base.has(v.id)),
    resolvedBaselineIds: baselineIds.filter((id) => !current.has(id)),
  };
}
