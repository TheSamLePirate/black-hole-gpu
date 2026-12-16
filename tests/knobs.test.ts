import { describe, expect, test } from "bun:test";
import { KNOBS, knobWanted } from "../src/quality/knobs";
import { CURRENT_LOAD_GRAPH } from "../src/load/graph/current";
import { defaultSettings } from "../src/settings";
import { SCHEMA } from "../src/ui/schema";

// PLAN-REGLAGES-MACHINES A5 (RM0): every setting that touches the image or its cost has its class (src/quality/knobs.ts) — D6 lets only
// « precision » give way automatically; a new setting of the render section, or with an effect on the scene, the display or the size,
// fails here until it is classified.

const DEFAULTS = defaultSettings();

describe("the knobs (A5)", () => {
  const wanted = SCHEMA.filter((d) => knobWanted(d as { section?: string; effect?: string })).map((d) => d.key as string);

  test("every setting that touches the image or its cost is classified", () => {
    expect(wanted.filter((k) => !(k in KNOBS))).toEqual([]);
  });

  test("every classified knob is a real setting", () => {
    expect(Object.keys(KNOBS).filter((k) => !(k in DEFAULTS))).toEqual([]);
  });

  test("the loadings' labels (LOAD-6) name only classified or known settings", () => {
    const labelled = [...CURRENT_LOAD_GRAPH.settings.recompile, ...CURRENT_LOAD_GRAPH.settings.reload];
    expect(labelled.filter((k) => !(k in DEFAULTS))).toEqual([]);
  });

  test("negative witness: a setting removed from the table is caught", () => {
    const k = wanted[0]!;
    const without = { ...KNOBS } as Record<string, unknown>;
    delete without[k];
    expect(wanted.filter((x) => !(x in without))).toEqual([k]);
  });

  test("no content knob is automatic (D6; lightScenery proposed to the player since D23, 16 Dec 2026)", () => {
    const autoContent = (k: typeof KNOBS) =>
      Object.entries(k)
        .filter(([, v]) => v?.auto && v.cls === "content")
        .map(([key]) => key);
    expect(autoContent(KNOBS)).toEqual([]);
    // (positive witness: a content knob given an automatic rule is caught)
    expect(autoContent({ ...KNOBS, lightScenery: { ...KNOBS.lightScenery!, auto: "palier ≤ 1" } })).toEqual(["lightScenery"]);
  });
});

test("the plan's annex is the table of the code (bun scripts/knobs.ts --write)", async () => {
  const { table } = await import("../scripts/knobs");
  const doc = await Bun.file(new URL("../docs/PLAN-REGLAGES-MACHINES.md", import.meta.url)).text();
  const a = doc.indexOf("<!-- knobs:begin (bun scripts/knobs.ts --write) -->");
  const b = doc.indexOf("<!-- knobs:end -->");
  expect(a).toBeGreaterThan(0);
  expect(doc.slice(a, b)).toContain(table().split("\n")[2]!);
  expect(
    doc
      .slice(a, b)
      .split("\n")
      .filter((l) => l.startsWith("| `")).length,
  ).toBe(
    table()
      .split("\n")
      .filter((l) => l.startsWith("| `")).length,
  );
});
