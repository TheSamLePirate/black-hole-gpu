import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The mission editor at war, with every option (docs/PLAN-GUERRE-AAA.md W11 — Sam: « un éditeur de mission AAA avec toutes les options,
// afin de créer n'importe quelle mission », « avec possibilité de sauvegarder, exporter/importer des missions »). By real clicks: the
// editor opened from the missions panel; a war template taken (« Escorte longue avec ravitaillement »: the fleet's cargo, TEXACO, two
// fighters after the cargo); a trigger added (an objective done → said, a unit turned); the start's wingmen and fuel; each objective's
// points; kept in the library; exported (the file's content read back) and imported again (a file given to the editor's import); flown:
// the cargo an A320 of the fleet, TEXACO a fleet tanker on its racetrack — the wheel's « Ravitaillement » joining that one, not another.
//
// Done when: every tab drawn and used; the mission kept, exported, imported, flown with its war units. Duration: about 2 min (kerr-mini).

describe.skipIf(!E2E)("the mission editor at war: a template, every option, kept, exported, imported, flown", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-editor";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const E = `__bh.flight.missions.editor`;

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (an export's file caught: its content kept where the test reads it)
    await app.js(`(() => { const o = HTMLAnchorElement.prototype.click; window.__saved = [];
      HTMLAnchorElement.prototype.click = function () { if (this.download) { fetch(this.href).then((r) => r.text()).then((t) => window.__saved.push({ name: this.download, text: t })); return; } return o.call(this); }; return 1; })()`);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("a template, every tab, kept, exported, imported, flown", async () => {
    await app.scenario("Éditeur de missions de guerre · un modèle, toutes les options, sauvegarde, export, import, vol");
    app.steps(["l'éditeur, un modèle de guerre", "déclencheur, départ, objectifs", "garder, exporter, importer", "voler la mission"]);

    await app.step("l'éditeur, un modèle de guerre");
    await app.js(`(() => { __bh.flight.challenges.open(); return 1; })()`);
    await app.click(`[data-testid="chp-msn-new"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="mission-editor"]')`, 5000);
    await app.click(`[data-testid="me-tab-library"]`);
    await app.click(`[data-testid="me-tpl-war-ravito"]`);
    await app.waitFor(`${E}.draft.units.some((u) => u.tanker) && ${E}.draft.units.some((u) => u.fleet)`, 5000);
    await app.click(`[data-testid="me-tab-map"]`);
    await app.js(`(() => { ${E}.map.flyTo(42.85, 6.4, 8, 0.2); return 1; })()`);
    await app.waitFor(`document.querySelectorAll('.me-card').length >= 4`, 5000);
    await shot("e1-carte");
    const units = await app.js<string[]>(
      `${E}.draft.units.map((u) => u.kind + (u.fleet ? "/cargo" : "") + (u.tanker ? "/tanker" : "") + (u.prey ? "/prey:" + u.prey : "") + (u.route ? "/plan:" + u.route.length : ""))`,
    );
    console.log(`  the template's units: ${units.join(", ")}`);
    expect(units).toContain("airliner/cargo/plan:1");
    expect(units).toContain("airliner/tanker");
    await app.stepDone(units.join(", "));

    await app.step("déclencheur, départ, objectifs");
    // (a trigger: added by its button, then set — when the bandits are down, TEXACO turned home and a word said)
    await app.click(`[data-testid="me-tab-triggers"]`);
    await app.click(`[data-testid="me-add-trigger"]`);
    await app.js(`(() => { const d = ${E}.draft, tr = d.extra.at(-1); tr.when = { done: "bandits" };
      tr.do = [{ say: "Ciel clair, TEXACO rentre." }, { course: { unit: "tk", hdg: 300 } }]; ${E}.refresh(); return 1; })()`);
    await shot("e2-declencheurs");
    await app.click(`[data-testid="me-tab-start"]`);
    await app.js(
      `(() => { const d = ${E}.draft; d.title = "Escorte e2e"; d.startMore = { ...d.startMore, wingmen: 2, fuel: 0.4 }; ${E}.refresh(); return 1; })()`,
    );
    await shot("e3-depart");
    await app.click(`[data-testid="me-tab-objectives"]`);
    await app.js(
      `(() => { const d = ${E}.draft; d.objMeta = { ...(d.objMeta ?? {}), escort: { points: 60 } }; ${E}.refresh(); return 1; })()`,
    );
    await shot("e4-objectifs");
    await app.stepDone("déclencheur « bandits » ajouté, 2 ailiers, carburant 40 %, escorte 60 points");

    await app.step("garder, exporter, importer");
    await app.click(`[data-testid="me-keep"]`);
    await app.waitFor(`__bh.flight.missions.mine().some((m) => m.title === "Escorte e2e")`, 5000);
    const kept = await app.js<{ id: string; wingmen: number; trig: boolean; points: number | undefined }>(`(() => {
      const m = __bh.flight.missions.mine().find((x) => x.title === "Escorte e2e");
      return { id: m.id, wingmen: m.start.wingmen, trig: m.triggers.some((t) => t.when.done === "bandits" && t.do.some((a) => a.course)),
        points: m.objectives.find((o) => o.id === "escort")?.points }; })()`);
    console.log(`  kept: ${JSON.stringify(kept)}`);
    expect(kept.wingmen).toBe(2);
    expect(kept.trig).toBeTrue();
    expect(kept.points).toBe(60);
    await app.click(`[data-testid="me-tab-library"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="me-lib-${kept.id}"]')`, 5000);
    await shot("e5-bibliotheque");
    await app.js(
      `(() => { [...document.querySelectorAll('[data-testid="me-lib-${kept.id}"] button')].find((b) => /Exporter|Export/.test(b.textContent)).click(); return 1; })()`,
    );
    await app.waitFor(`window.__saved.length >= 1`, 5000);
    const file = await app.js<{ name: string; text: string }>(`window.__saved[0]`);
    const back = JSON.parse(file.text) as { id: string; units: { tanker?: boolean }[] };
    console.log(`  exported: ${file.name}, ${file.text.length} characters, ${back.units.length} units`);
    expect(back.id).toBe(kept.id);
    // (imported again under another id: the editor's import given the file)
    const n =
      await app.js<number>(`(async () => { const x = JSON.parse(window.__saved[0].text); x.id = "imported-e2e"; x.title = "Importée";
      return await ${E}.importFiles([new File([JSON.stringify(x)], "mission.json", { type: "application/json" })]); })()`);
    expect(n).toBe(1);
    await app.waitFor(`__bh.flight.missions.mine().some((m) => m.id === "imported-e2e")`, 5000);
    await app.stepDone(`gardée ${kept.id}, exportée (${file.text.length} car.), réimportée`);

    await app.step("voler la mission");
    await app.click(`[data-testid="me-tab-map"]`);
    await app.click(`[data-testid="me-fly"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="mission-brief"]')`, 60_000);
    await app.click(`[data-testid="mission-go"]`);
    await app.waitFor(`__bh.flight.missions.state()?.status === "flying" && __bh.flight.missions.state()?.pending === 0`, 30_000);
    await app.waitFor(`!!__bh.camera.mission.units.get("tk")?.target && !!__bh.camera.mission.units.get("cargo")?.target`, 15_000);
    const W = await app.js<{ tk: boolean; cargo: boolean; wing: number; join: boolean }>(`(() => {
      const c = __bh.camera, W = c.combat.world, M = c.mission, tk = W.target(M.units.get("tk").target), cg = W.target(M.units.get("cargo").target);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.tankerStart({});
      return { tk: tk?.fleetK !== undefined && tk.fleetDrawn === true && tk.name === "TEXACO 11", cargo: cg?.fleetK !== undefined && cg.fleetDrawn === false,
        wing: c.wing?.list.filter((w) => w.jet.prof.id === "f35").length ?? 0, join: c.tankerPending === tk?.id }; })()`);
    console.log(`  flown: ${JSON.stringify(W)}`);
    expect(W.tk).toBeTrue();
    expect(W.cargo).toBeTrue();
    expect(W.join).toBeTrue();
    await app.js(`(() => { __bh.settings.shipMount = "cockpit"; return 1; })()`);
    await app.settled(60_000);
    await shot("e6-vol");
    await app.stepDone(`TEXACO de la flotte, cargo de la flotte, ${W.wing} ailier(s), ravitaillement sur TEXACO`);
  }, 300_000);
});
