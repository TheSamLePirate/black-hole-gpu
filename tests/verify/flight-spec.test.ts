import { describe, expect, test } from "bun:test";
import { GUIDANCE, type GuidanceOwner } from "../../src/controller/guidance";
import { GUIDANCE_SPEC } from "../../src/verify/flight-spec";

// The arbiter's table implements the declared specification of who may fly each automation (src/verify/flight-spec.ts, V4):
// two keys, so a flag flipped in the table is no longer a specification changed with it.

const disagreements = (table: readonly Pick<GuidanceOwner, "id" | "f35Only" | "variant" | "airborne">[]) => {
  const out: string[] = [];
  const ids = new Set(table.map((g) => g.id));
  for (const id of Object.keys(GUIDANCE_SPEC)) if (!ids.has(id as never)) out.push(`${id}: in the specification, not in the table`);
  for (const g of table) {
    const s = GUIDANCE_SPEC[g.id];
    if (!s) out.push(`${g.id}: in the table, not in the specification`);
    else {
      if (s.f35Only !== g.f35Only) out.push(`${g.id}: f35Only ${g.f35Only}, specified ${s.f35Only}`);
      if (s.variant !== g.variant) out.push(`${g.id}: variant ${g.variant ?? "—"}, specified ${s.variant ?? "—"}`);
      if (!!s.airborne !== !!g.airborne) out.push(`${g.id}: airborne ${!!g.airborne}, specified ${!!s.airborne}`);
    }
  }
  return out;
};

describe("the arbiter's table against its specification", () => {
  test("every owner as specified: the F-35's, each carrier automation its version's", () => {
    expect(disagreements(GUIDANCE)).toEqual([]);
  });

  test("positive witness: a flag flipped, a version swapped, an owner forgotten — each seen", () => {
    const flip = GUIDANCE.map((g) => (g.id === "rwy" ? { ...g, f35Only: !g.f35Only } : g));
    const swap = GUIDANCE.map((g) => (g.id === "trap" ? { ...g, variant: "B" as const } : g));
    const gone = GUIDANCE.filter((g) => g.id !== "hold");
    const ground = GUIDANCE.map((g) => (g.id === "aar" ? { ...g, airborne: undefined } : g));
    expect(disagreements(ground)).toEqual(["aar: airborne false, specified true"]);
    expect(disagreements(flip)).toEqual(["rwy: f35Only false, specified true"]);
    expect(disagreements(swap)).toEqual(["trap: variant B, specified C"]);
    expect(disagreements(gone)).toEqual(["hold: in the specification, not in the table"]);
  });
});
