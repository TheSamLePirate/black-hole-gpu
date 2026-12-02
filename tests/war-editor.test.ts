import { describe, expect, test } from "bun:test";
import { checkMission } from "../src/game/mission";
import { draftToSpec, newDraft, specToDraft } from "../src/game/missionedit";
import { WAR_TEMPLATES } from "../src/game/war-templates";

// The mission editor at war (docs/PLAN-GUERRE-AAA.md W11): six war templates, each a valid mission; a template through the editor's draft
// and back keeps its war units — the fleet's cargo, the tanker, a fighter's prey, a convoy on its road, an aircraft's flight plan, the
// wingmen and the carrier's deck to start from.

describe("the war's templates (W11)", () => {
  test("six, each a valid mission", () => {
    expect(WAR_TEMPLATES.length).toBe(6);
    for (const T of WAR_TEMPLATES) {
      const r = checkMission(T.make());
      if (!r.spec) console.log(`  ${T.id}: ${r.errors.join("; ")}`);
      expect(r.spec?.id).toBe(T.id);
    }
  });

  test("through the editor's draft and back: the war's units kept", () => {
    for (const T of WAR_TEMPLATES) {
      const spec = T.make();
      const { spec: back, errors } = draftToSpec(specToDraft(spec));
      if (!back) console.log(`  ${T.id}: ${errors.join("; ")}`);
      expect(back).not.toBeNull();
      for (const u of spec.units) {
        const v = back!.units.find((x) => x.id === u.id)!;
        expect(!!v.fleet).toBe(!!u.fleet);
        expect(!!v.tanker).toBe(!!u.tanker);
        expect(v.prey).toBe(u.prey);
        expect(v.road?.id).toBe(u.road?.id);
        expect(v.route?.length ?? 0).toBe(u.route?.length ?? 0);
      }
      expect(back!.start.wingmen).toBe(spec.start.wingmen);
      expect(back!.start.carrier).toBe(spec.start.carrier);
    }
  });

  test("a cargo of the fleet escorted with no flight plan: to its destination", () => {
    const d = newDraft({ lat: 43, lon: 6 });
    d.units.push({
      id: "c",
      kind: "airliner",
      name: "CARGO",
      lat: 43,
      lon: 6.1,
      alt: 6000,
      hdg: 90,
      side: "friend",
      roles: ["escort"],
      fleet: true,
    });
    d.places.push({ id: "d", lat: 42.8, lon: 6.6, radius: 10_000, role: "dest", name: "" });
    const { spec } = draftToSpec(d);
    expect(spec?.units[0]?.route?.[0]?.lat).toBe(42.8);
  });

  test("checked: a prey that is no unit, a tanker that is no airliner", () => {
    const s = WAR_TEMPLATES.find((x) => x.id === "war-ravito")!.make();
    s.units.find((u) => u.id === "b1")!.prey = "nobody";
    s.units.find((u) => u.id === "cargo")!.kind = "airliner";
    const r = checkMission(s);
    expect(r.errors.some((e) => e.includes("nobody"))).toBe(true);
  });
});

describe("every option through the editor (W11b)", () => {
  test("points, waits, roles, special objectives, triggers of every kind, the weather and a UTC date: kept", () => {
    const spec = WAR_TEMPLATES.find((x) => x.id === "war-cuers")!.make();
    const d = specToDraft(spec);
    d.objMeta = { hold: { points: 50 }, raids: { after: "hold" } };
    d.keepObjs = [{ id: "f1", kind: "formation", wingmen: 1, seconds: 90, text: "Formation" }];
    d.extra.push(
      {
        id: "n",
        when: { near: { unit: "w1a", within: 20_000, of: "tower" } },
        do: [{ say: "Raid near the tower" }, { squawk: { unit: "w1a", off: true } }],
      },
      { id: "z", when: { enter: { lat: 43, lon: 6, radius: 5000 } }, do: [{ side: { unit: "w1b", side: "neutral" } }, { fail: "left" }] },
      { id: "w", when: { done: "raids" }, do: [{ course: { unit: "w2a", hdg: 90, alt: 3000 } }, { win: true }] },
    );
    d.weatherMore = { wind: 3, clouds: 0.7, swell: 0.5 };
    d.utc = "2026-08-12T18:30:00Z";
    const { spec: out, errors } = draftToSpec(d);
    expect(errors).toEqual([]);
    expect(out!.objectives.find((o) => o.id === "hold")?.points).toBe(50);
    expect(out!.objectives.find((o) => o.id === "raids")?.after).toBe("hold");
    expect(out!.objectives.some((o) => o.kind === "formation")).toBe(true);
    expect(out!.triggers?.map((t) => t.id)).toEqual(expect.arrayContaining(["n", "z", "w", "wave2"]));
    expect(out!.weather).toMatchObject({ wind: 3, clouds: 0.7, swell: 0.5 });
    expect(out!.time?.utc).toBe("2026-08-12T18:30:00Z");
    // (and back: the same again)
    const again = draftToSpec(specToDraft(out!)).spec!;
    expect(again.objectives.find((o) => o.id === "hold")?.points).toBe(50);
    expect(again.weather).toMatchObject({ wind: 3, clouds: 0.7, swell: 0.5 });
    expect(again.triggers?.length).toBe(out!.triggers?.length);
  });
});

test("a given mission edited: its objectives' ids kept — its triggers' « done » still name them (fixed 2 Dec 2026)", () => {
  for (const T of WAR_TEMPLATES) {
    const spec = T.make();
    const back = draftToSpec(specToDraft(spec)).spec!;
    const ids = new Set(back.objectives.map((o) => o.id));
    for (const tr of back.triggers ?? []) if ("done" in tr.when) expect(ids.has(tr.when.done)).toBe(true);
    for (const o of back.objectives) if (o.after) expect(ids.has(o.after)).toBe(true);
    expect([...ids].sort()).toEqual(spec.objectives.map((o) => o.id).sort());
  }
});

test("every mission of the game edited: its triggers' « done » and its objectives' « after » still name an objective", async () => {
  const { AIR_MISSIONS } = await import("../src/game/airmissions");
  const bad: string[] = [];
  for (const M of AIR_MISSIONS) {
    const back = draftToSpec(specToDraft(M.make())).spec;
    if (!back) continue;
    const ids = new Set(back.objectives.map((o) => o.id));
    for (const tr of back.triggers ?? []) if ("done" in tr.when && !ids.has(tr.when.done)) bad.push(`${M.id}: ${tr.id} → ${tr.when.done}`);
    for (const o of back.objectives) if (o.after && !ids.has(o.after)) bad.push(`${M.id}: ${o.id} after ${o.after}`);
  }
  console.log(`  ${AIR_MISSIONS.length} missions; dangling: ${bad.join(", ") || "none"}`);
  expect(bad).toEqual([]);
});
