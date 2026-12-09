// The dashboard's readers of the proofs (scripts/dashboard/behaviour.ts) and of its pictures and films (runs.ts shotRun,
// promo.ts resolveBanner): what the Proofs view shows is what the files say — the explorers' headers, their invariants, the
// ratchets — and a picture's run is the run that made it.
import { expect, test } from "bun:test";
import { baselinesOf, behaviourSnapshot, commentFor, declaredInvariants, headerOf, invariantsOf } from "../scripts/dashboard/behaviour";
import { resolveBanner } from "../scripts/dashboard/promo";
import { shotRun } from "../scripts/dashboard/runs";
import { EXPLORERS } from "../src/verify/explorers";

const HEADER = `// The formation law over the REAL code (docs/PLAN.md V7): what the wingmen fly
// in a closed loop. The invariants a pilot relies on:
//   FORM-1  the law's orders stay within the airframe's: bank ≤ 45°,
//           the integrators wound no farther than their limit;
//   FORM-2  never touching the leader;
//   PCD-KEYS — a key the display lists never throws;
//   - CREW-1…5 below: each order answered once.
// (a note, not the header)
import { x } from "y";
`;

test("an explorer's header: its first paragraph, its invariants and their continued lines", () => {
  const h = headerOf(HEADER);
  expect(h.about).toBe(
    "The formation law over the REAL code (docs/PLAN.md V7): what the wingmen fly in a closed loop. The invariants a pilot relies on:",
  );
  // (« CREW-1…5 below: » names a range, not one invariant: each has its own text where it is checked)
  expect(h.docs.map((d) => d.id)).toEqual(["FORM-1", "FORM-2", "PCD-KEYS"]);
  expect(h.docs[0]!.desc).toBe(
    "the law's orders stay within the airframe's: bank ≤ 45°, the integrators wound no farther than their limit;",
  );
  // (negative: a file with no header comment says nothing)
  expect(headerOf('import { x } from "y";\n')).toEqual({ about: "", docs: [] });
});

test("the invariants a test names, declared ones' texts and a check's comment", () => {
  const src = `v.push({ id: "FORM-2:CLEAR", why }); fail("CREW-1:ANSWERED-ONCE"); const t = "UI-STATE-X"; "not-an-id";
    // MODE-1: a change accepted goes where asked
    if (x) v.push({ id: "MODE-1:REACHES" });`;
  expect(invariantsOf(src)).toEqual(["CREW-1:ANSWERED-ONCE", "FORM-2:CLEAR", "MODE-1:REACHES"]);
  expect(commentFor(src, "MODE-1:REACHES")).toBe("a change accepted goes where asked");
  expect(commentFor(src, "FORM-9")).toBe("");
  const decl = declaredInvariants(`{ id: "FLT-1:ONE-GUIDANCE", text: "At most one \\"automation\\"." }`);
  expect(decl.get("FLT-1:ONE-GUIDANCE")).toBe('At most one \\"automation\\".');
});

test("the ratchets: KNOWN_… and …_HOLES lists, their entries", () => {
  const src = `const KNOWN_CROSSINGS = new Set([\n  "a|b",\n  "c|d",\n]);\nexport const GUIDANCE_HOLES: readonly string[] = [];\nconst OTHER = ["x"];`;
  expect(baselinesOf("f.ts", src)).toEqual([
    { name: "KNOWN_CROSSINGS", file: "f.ts", items: ["a|b", "c|d"] },
    { name: "GUIDANCE_HOLES", file: "f.ts", items: [] },
  ]);
});

test("the behaviour's snapshot: every registered explorer, the machines drawn, the interface cut in parts", async () => {
  const s = await behaviourSnapshot();
  expect(s.explorers.map((e) => e.file)).toEqual(EXPLORERS.map((e) => e.file));
  // (most explorers describe their invariants: the view shows a text, not a bare id)
  const all = s.explorers.flatMap((e) => e.invariants);
  expect(all.length).toBeGreaterThan(80);
  expect(all.filter((i) => i.desc).length / all.length).toBeGreaterThan(0.8);
  for (const id of ["escape", "modes", "guidance", "a320-phases"]) {
    const g = s.graphs.find((x) => x.id === id);
    expect(g?.mermaid.startsWith("flowchart LR")).toBe(true);
    expect(g!.pairs.length).toBeGreaterThan(0);
  }
  // (the interface's parts together are its whole walk; each part's coverage is the whole's)
  const parts = s.graphs.filter((g) => g.coverage === "ui-walk");
  const walk = s.coverage.find((c) => c.id === "ui-walk");
  if (walk) {
    expect(parts.reduce((n, g) => n + g.edges, 0)).toBe(walk.total);
    expect(parts.reduce((n, g) => n + g.holes, 0)).toBe(walk.total - walk.walked);
  }
  expect(s.baselines.some((b) => b.name === "UI_WALK_HOLES")).toBe(true);
});

test("a picture's run: a dashboard run's folder, an e2e report's test, else the first folder", () => {
  expect(shotRun("dash/20261209-1-x/shots/a.png")).toEqual({ run: "dash/20261209-1-x", label: "shots · a.png" });
  expect(shotRun("e2e-reports/20261209-190612-mac/ui-walk/01/shots/end.jpg")).toEqual({
    run: "e2e-reports/20261209-190612-mac/ui-walk",
    label: "01/shots · end.jpg",
  });
  expect(shotRun("20261205-mars/b.jpg")).toEqual({ run: "20261205-mars", label: "b.jpg" });
  expect(shotRun("c.png")).toEqual({ run: "(loose)", label: "c.png" });
});

test("a promo film's banner made readable: its constants put in, the profile's label dropped, nothing raw left", () => {
  const src = 'const SECONDS = Number(process.env.PROMO_S ?? 96);\nconst CODE = "LFPG";\n';
  // (a banner as its file writes it: « $[x} » stands for a template placeholder — written so, the linter leaves it)
  const raw = (s: string) => s.replace(/\$\[/g, "${");
  expect(resolveBanner(raw("paysages · $[SECONDS} s en $[promoLabel(R)}"), src)).toBe("paysages · 96 s");
  expect(resolveBanner(raw("vue aéroport $[CODE} · radio ($[RADIO})"), src)).toBe("vue aéroport LFPG · radio (…)");
  expect(resolveBanner(raw("PV5 · amarrage, $[speed(x)}"), src)).toBe("PV5 · amarrage");
  expect(resolveBanner(raw("le ciel, ~$[S} s"), "")).toBe("le ciel");
});
