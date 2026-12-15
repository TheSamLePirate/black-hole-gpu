// The loadings' graph (src/load/graph — docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md, VC3). These tests judge the graph itself
// and its rules on worlds written here — the witnesses of rule 3: each rule sees a defect put in, and stays silent without it.
// The graph against the live code (grounding, the sites) is `bun scripts/load-graph.ts --check`, kept out of `bun test` until
// Sam wires it (15 Dec 2026: « when it has proved itself »); KERR_LOAD_GATE=1 runs it here too.
import { describe, expect, test } from "bun:test";
import { CURRENT_LOAD_GRAPH, LOAD_BASELINE } from "../src/load/graph/current";
import { groundLoadGraph } from "../src/load/graph/grounding";
import type { InventorySite, LoadGraph, LoadTransition } from "../src/load/graph/schema";
import { diffLoadBaseline, type LoadInputs, verifyLoadGraph } from "../src/load/graph/verify";
import { featureSettings, keyBit } from "../scripts/load-inventory";

const site = (over: Partial<InventorySite>): InventorySite => ({
  kind: "fetch",
  file: "src/a.ts",
  line: 1,
  within: "f",
  atCreation: false,
  what: "u",
  ...over,
});

/** A small world: one key bit, one data work, one anticipation, two transitions. */
const world = (): LoadGraph => ({
  version: "t",
  capturedAt: "t",
  works: [
    { id: "K1", family: "key", label: "jet", files: ["src/r.ts"], bits: ["4"] },
    { id: "D1", family: "data", label: "tiles", files: ["src/a.ts", "src/m.ts"], stages: ["earth"] },
  ],
  anticipations: [{ id: "AH1", label: "ahead", at: { file: "src/m.ts", anchor: "prewarm(" }, covers: ["K1"], sites: ["prewarmNear()"] }],
  transitions: [
    { id: "T1", label: "go", at: { file: "src/m.ts", anchor: "go(" }, works: ["K1", "D1"], ahead: ["AH1"], cold: "V", warm: "I" },
    {
      id: "T2",
      label: "launch",
      at: { file: "src/m.ts", anchor: "launch(" },
      works: ["D1"],
      ahead: [],
      veil: true,
      holds: "the veil",
      cold: "B",
      warm: "B",
    },
  ],
  settings: { recompile: ["jet"], reload: [] },
  outOfJourney: [],
});
const inputs = (over: Partial<LoadInputs> = {}): LoadInputs => ({
  sites: [
    site({}),
    site({ kind: "key", file: "src/r.ts", what: "featureKey |= 4" }),
    site({ kind: "stage", what: "stage earth" }),
    site({ kind: "prewarm", file: "src/m.ts", what: "prewarmNear()" }),
    site({ kind: "veil", file: "src/m.ts", what: "gameEntry.play()" }),
  ],
  settingNames: ["jet", "band"],
  featureSettings: ["jet"],
  keyBit,
  ...over,
});
const ids = (g: LoadGraph, i = inputs()) => verifyLoadGraph(g, i).violations.map((v) => v.id);
const errors = (g: LoadGraph, i = inputs()) =>
  verifyLoadGraph(g, i)
    .violations.filter((v) => v.severity === "error")
    .map((v) => v.id);
const withT = (g: LoadGraph, id: string, over: Partial<LoadTransition>): LoadGraph => ({
  ...g,
  transitions: g.transitions.map((t) => (t.id === id ? { ...t, ...over } : t)),
});

describe("the loadings' graph as it stands", () => {
  test("LOAD-0: its ids are unique, its references resolve, its classes are well formed", () => {
    const report = verifyLoadGraph(CURRENT_LOAD_GRAPH, {
      sites: [],
      settingNames: [...CURRENT_LOAD_GRAPH.settings.recompile, ...CURRENT_LOAD_GRAPH.settings.reload],
      featureSettings: [],
      keyBit,
    });
    expect(report.byInvariant["LOAD-0:GRAPH-INTEGRITY"]).toEqual([]);
  });

  test("its baseline holds only gaps the rules can produce, each once", () => {
    expect(new Set(LOAD_BASELINE).size).toBe(LOAD_BASELINE.length);
    for (const id of LOAD_BASELINE) expect(id).toMatch(/^load[1-4]:/);
  });

  test.if(process.env.KERR_LOAD_GATE === "1")(
    "against the live code (KERR_LOAD_GATE=1): grounded, mapped, held by the ratchet",
    async () => {
      const proc = Bun.spawnSync(["bun", "scripts/load-graph.ts", "--check"], { stdout: "pipe", stderr: "pipe" });
      expect(proc.stdout.toString()).not.toContain("✗");
      expect(proc.exitCode).toBe(0);
    },
  );
});

describe("the rules' witnesses", () => {
  test("negative witness: the small world is clean but for its declared gaps", () => {
    expect(errors(world())).toEqual([]);
    expect(ids(world())).toEqual(["load1:holds:T2"]);
  });

  test("LOAD-0: a duplicate id, a dangling reference, B without what holds, a veil not B, warm worse than cold", () => {
    const g = world();
    expect(errors({ ...g, works: [...g.works, g.works[0]!] })).toContain("load0:dup:K1");
    expect(errors(withT(g, "T1", { works: ["K9"] }))).toContain("load0:ref:T1:K9");
    expect(errors(withT(g, "T2", { holds: undefined }))).toContain("load0:holds:T2");
    expect(errors(withT(g, "T1", { holds: "x" }))).toContain("load0:holds-not-b:T1");
    expect(errors(withT(g, "T2", { warm: "V", holds: "x" }))).toContain("load0:veil:T2");
    expect(errors(withT(g, "T1", { cold: "I", warm: "V" }))).toContain("load0:warm-worse:T1");
  });

  test("LOAD-1 and LOAD-2: a transition declared B or A is a gap of the ratchet; a veil no transition declares is an error", () => {
    expect(ids(withT(world(), "T1", { cold: "A" }))).toContain("load2:blind:T1:cold");
    expect(errors({ ...world(), transitions: world().transitions.map((t) => ({ ...t, veil: false })) })).toContain("load1:veil-unowned");
  });

  test("LOAD-3: a key bit nothing asks ahead is a gap; a transition declared invisible cold over it is an error", () => {
    const g: LoadGraph = { ...world(), anticipations: [] };
    expect(ids(withT(g, "T1", { ahead: [] }))).toContain("load3:unanticipated:K1");
    expect(errors(withT(g, "T1", { ahead: [], cold: "I", warm: "I" }))).toContain("load3:optimistic:T1");
    // (served by its anticipation, the same transition may be declared invisible)
    expect(errors(withT(world(), "T1", { cold: "I", warm: "I" }))).toEqual([]);
  });

  test("LOAD-4: a synchronous pipeline outside a constructor is a gap; in a constructor, or async, it is not", () => {
    const late = site({ kind: "pipeline", async: false, within: "Pass.draw", what: "p" });
    expect(ids(world(), inputs({ sites: [...inputs().sites, late] }))).toContain("load4:late-sync:src/a.ts#Pass.draw");
    expect(ids(world(), inputs({ sites: [...inputs().sites, { ...late, atCreation: true }] })).some((i) => i.startsWith("load4"))).toBe(
      false,
    );
    expect(ids(world(), inputs({ sites: [...inputs().sites, { ...late, async: true }] })).some((i) => i.startsWith("load4"))).toBe(false);
  });

  test("LOAD-6: a setting featuresOf reads but not labelled, or a label that is no setting, is an error", () => {
    expect(errors(world(), inputs({ featureSettings: ["jet", "band"] }))).toContain("load6:unlabelled:band");
    expect(errors({ ...world(), settings: { recompile: ["jet", "nope"], reload: [] } })).toContain("load6:unknown:nope");
  });

  test("LOAD-7: a file, a key bit, a stage, an anticipation the graph does not own is an error", () => {
    const more = (s: InventorySite) => errors(world(), inputs({ sites: [...inputs().sites, s] }));
    expect(more(site({ file: "src/new.ts" }))).toContain("load7:file:src/new.ts");
    expect(more(site({ kind: "key", file: "src/r.ts", what: "featureKey |= 8" }))).toContain("load7:key:8");
    expect(more(site({ kind: "stage", what: "track ranger" }))).toContain("load7:stage:ranger");
    expect(more(site({ kind: "prewarm", file: "src/m.ts", what: "prewarmEarthFlight()" }))).toContain("load7:prewarm:prewarmEarthFlight()");
  });

  test("the ratchet: a new gap fails, a gap gone must leave the baseline", () => {
    const report = verifyLoadGraph(withT(world(), "T1", { cold: "A" }), inputs());
    const d = diffLoadBaseline(report, ["load1:holds:T2", "load2:blind:T9:cold"]);
    expect(d.newViolations.map((v) => v.id)).toEqual(["load2:blind:T1:cold"]);
    expect(d.resolvedBaselineIds).toEqual(["load2:blind:T9:cold"]);
  });

  test("grounding: a file gone, an anchor moved", () => {
    const files: Record<string, string> = { "src/a.ts": "", "src/r.ts": "", "src/m.ts": "prewarm( go(" };
    const issues = groundLoadGraph(world(), (f) => files[f] ?? null).map((i) => `${i.kind} ${i.subject}`);
    expect(issues).toEqual(["missing-anchor T2"]);
    expect(groundLoadGraph(world(), (f) => (f === "src/a.ts" ? null : (files[f] ?? null))).map((i) => i.kind)).toContain("missing-file");
  });

  test("featuresOf's settings are read from its syntax tree", () => {
    const text = `class R { private featuresOf(s: Settings) { return (BANDS[s.band] ? 1 : 0) | (s.jet && !s.wormhole ? 4 : 0); } other(s: S) { return s.spin; } }`;
    expect(featureSettings(text)).toEqual(["band", "jet", "wormhole"]);
  });
});
