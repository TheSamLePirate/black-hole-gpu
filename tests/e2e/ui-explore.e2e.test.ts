import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { type GameMode, type ModeState, planMode } from "../../src/game/modes";
import { MODE_STEP_EFFECTS } from "../../src/verify/machines/modes";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame, menusUp } from "./lib/ui";

// The interface explored in the real page (docs/PLAN-VERIFICATION-REELLE.md V5c) — class: contract. Every surface the game
// registers in __bh.ui (the registry the keys, the top bar, TARS and the API go through) opened by its action, then closed by the
// REAL Escape key (CDP), then two at a time: the surface Escape closes must be the one the browser draws in front (its computed
// z, the later among equals) — the rule ui/keys.ts executes and tests/verify/ui-escape.test.ts proves over a stand-in DOM. Then
// the game's modes changed through __bh.mode: each change's real state compared with the steps' declared effects
// (src/verify/machines/modes.ts MODE_STEP_EFFECTS, the spec of main.ts runModeStep).
// What it learns: passing, the stand-in DOM of the unit explorers says the truth about the real surfaces (their layers, their
// Escape, their close) and runModeStep does what the planner assumed; failing, which surface or step, with its numbers.
// Done when: every surface probed (opened, Escape, closed), the pairs, the modes — 0 JS error. Report:
// remote-results/ui-explore/report.json. Duration: ~2 min.

const OUT = "remote-results/ui-explore";

interface Snap {
  open: string[];
  esc: { layer: number; front: boolean; id: string | null }[];
}
interface Probe {
  id: string;
  opened: boolean;
  refused?: string;
  z: number | null;
  layer: number | null;
  closedByEscape: boolean;
  othersClosed: string[];
  closedByAction: boolean;
  leak: string[];
}

/** The page's helpers, installed once: a snapshot, a surface's real layer (the outermost positioned ancestor's z — the one the
 *  page's stacking orders by), two frames. */
const HELPERS = `(() => {
  window.__vx = {
    snap: () => ({ open: __bh.ui.state().openSurfaces, esc: __bh.ui.escape() }),
    z: (id) => {
      const sel = __bh.ui.surfaceSel(id);
      const el = sel && document.querySelector(sel);
      if (!el) return null;
      let z = null;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.position !== "static" && cs.zIndex !== "auto") z = Number(cs.zIndex);
      }
      return z;
    },
    frames: (n = 2) => new Promise((r) => { const f = () => (--n <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); }),
  };
  return true;
})()`;

describe.skipIf(!E2E)("ui-explore: every surface of __bh.ui and the modes, in the real page", () => {
  let app: App;
  const probes: Probe[] = [];
  const pairs: { a: string; b: string; front: string; closed: string[]; za: number | null; zb: number | null }[] = [];
  const modes: { from: string; to: GameMode; refused?: string; diff: string[] }[] = [];
  const maps: { tab: string; shown: string | null; available: boolean; closedByEscape: boolean; leak: string[] }[] = [];
  let baseline: string[] = [];

  const snap = () => app.js<Snap>("__vx.snap()");
  const frames = (n = 2) => app.js(`__vx.frames(${n})`);
  /** Back to the baseline: Escape until the stack is empty (5 at most), then the actions' close. What was left open. A menu
   *  left up (the title reopened by a surface's close…) stops the test: every probe after it would be taken over it. */
  async function clean(after: string): Promise<string[]> {
    for (let i = 0; i < 5; i++) {
      const s = await snap();
      if (!s.esc.length) break;
      await app.press("Escape");
      await frames();
    }
    const s = await snap();
    for (const id of s.open.filter((x) => !baseline.includes(x))) await app.js(`__bh.ui.close(${JSON.stringify(id)})`);
    await frames();
    if (await app.js<boolean>(`!!__bh.menu.state().pause`)) {
      await app.press("Escape");
      await frames();
    }
    const left = (await snap()).open.filter((x) => !baseline.includes(x));
    const up = await menusUp(app);
    if (up.length) {
      await app.shot(`${OUT}/menu-left-after-${after}.png`);
      throw new Error(
        `after ${after}: ${up.join(", ")} left up — the next probes would be taken over it (shot menu-left-after-${after}.png)`,
      );
    }
    return left;
  }

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    // (straight into a scene by the URL — no title: the first run's setup "left" the title by a class that went while the
    //  title stayed, and measured everything over it; Sam saw it on the mini's screen)
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps([
      "Caméra libre sur la Terre",
      "Chaque surface : ouvrir, Escape, fermer",
      "Par paires : Escape ferme celle de devant",
      "Modes : effets réels",
      "La carte : chaque onglet, Escape",
      "Caméras de l'ISS : jamais sur le vaisseau",
    ]);
    app.estimate(120);
    await app.step("Caméra libre sur la Terre");
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await app.js(`__bh.mode.set("free")`);
    await app.waitFor(`document.body.dataset.mode === "free"`, 15_000);
    await app.js(HELPERS);
    await clean("setup");
    await assertInGame(app, "setup");
    await app.shot(`${OUT}/setup.png`);
    baseline = (await snap()).open;
    console.log(`  baseline open: [${baseline}], menus up: [${await menusUp(app)}]`);
    await app.stepDone(`caméra libre, ${baseline.length} surface(s) ouverte(s) au départ`);
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ probes, pairs, modes, maps, errors: app?.cdp.errors ?? [] }, null, 1));
    app?.close();
    stopServer();
  });

  // (the compositions allowed, written here and bounded — PLAN-VERIFICATION-REELLE §3 rule 4: leaving the replay restores the game as
  //  it was before it, and the photo mode opened during the replay leaves with it — ui/replay.ts close → restore; the flight plan is a
  //  part of the full-screen map since PLAN-CARTES-AAA C5 — ui/chart/plan.ts —: they leave together)
  const COMPOSED: Record<string, string> = { "replay-bar": "photo-mode", "route-panel": "map-view" };

  test("1. each surface: opened by its action, closed by the real Escape, closed by its action — alone", async () => {
    await app.step("Chaque surface : ouvrir, Escape, fermer");
    const ids = (await app.js<string[]>("__bh.ui.listSurfaces()")).filter((id) => !["title"].includes(id));
    let n = 0;
    for (const id of ids) {
      await app.progress(`${++n}/${ids.length} ${id}`);
      await assertInGame(app, `before ${id}`);
      const before = await snap();
      if (before.open.includes(id)) continue;
      let refused: string | undefined;
      try {
        const r = await app.js<{ ok: boolean; refused?: string }>(
          `(() => { const r = __bh.ui.open(${JSON.stringify(id)}); return { ok: r.ok, refused: r.refused }; })()`,
        );
        if (!r.ok) refused = r.refused;
      } catch (e) {
        refused = `threw: ${String(e).slice(0, 120)}`;
      }
      await frames(3);
      const mid = await snap();
      const opened = mid.open.includes(id);
      const added = mid.esc.length - before.esc.length;
      const z = opened ? await app.js<number | null>(`__vx.z(${JSON.stringify(id)})`) : null;
      if (opened && ["camera-panel", "pause", "gis-panel", "player-settings"].includes(id)) await app.shot(`${OUT}/alone-${id}.png`);
      // (its own entry — the one it added, at the end of the stack —, not the front one: the first run read the front, the
      //  title's when the title was up)
      const own = added > 0 ? mid.esc[mid.esc.length - 1] : undefined;
      await app.press("Escape");
      await frames(3);
      // (a surface that leaves by a transition — the scenes' backdrop — given its time; one without Escape — the console — not)
      if (opened && added > 0) await app.waitOptional(`!__bh.ui.state().openSurfaces.includes(${JSON.stringify(id)})`, 1_500);
      const after = await snap();
      const closedByEscape = opened && !after.open.includes(id);
      const othersClosed = mid.open.filter((x) => x !== id && !after.open.includes(x));
      let closedByAction = closedByEscape;
      if (opened && !closedByEscape) {
        await app.js(`__bh.ui.close(${JSON.stringify(id)})`);
        await frames(2);
        closedByAction = !(await snap()).open.includes(id);
      }
      const leak = await clean(id);
      probes.push({ id, opened, refused, z, layer: own ? own.layer : null, closedByEscape, othersClosed, closedByAction, leak });
    }
    for (const p of probes)
      console.log(
        `  ${p.opened ? "●" : "○"} ${p.id.padEnd(22)} z ${String(p.z).padStart(4)} layer ${String(p.layer).padStart(4)} esc ${p.closedByEscape ? "✓" : "·"} close ${p.closedByAction ? "✓" : "✗"}${p.refused ? `  (${p.refused})` : ""}${p.othersClosed.length ? `  ESC ALSO CLOSED ${p.othersClosed}` : ""}${p.leak.length ? `  LEFT OPEN ${p.leak}` : ""}`,
      );
    const opened = probes.filter((p) => p.opened);
    console.log(`  ${opened.length}/${probes.length} opened, ${opened.filter((p) => p.closedByEscape).length} closed by Escape`);
    // UIX-1: one Escape closes one surface — never another with it
    const alsoClosed = (p: (typeof probes)[number]) => p.othersClosed.filter((x) => x !== COMPOSED[p.id]);
    expect(probes.filter((p) => alsoClosed(p).length).map((p) => `${p.id}: also ${alsoClosed(p)}`)).toEqual([]);
    // UIX-2: its action closes what it opened, and nothing stays open behind
    expect(opened.filter((p) => !p.closedByAction).map((p) => p.id)).toEqual([]);
    expect(probes.filter((p) => p.leak.length).map((p) => `${p.id}: ${p.leak}`)).toEqual([]);
    // UIX-3: a surface on the Escape stack sits on the side of the windows' band (40..49) its layer says — the layer decides
    // what Escape closes first (ui/keys.ts: 50 by default, a window's z)
    const side = (z: number) => (z >= 50 ? "over" : "band-or-under");
    expect(
      opened
        .filter((p) => p.layer !== null && p.z !== null && side(p.layer) !== side(p.z))
        .map((p) => `${p.id}: layer ${p.layer}, z ${p.z}`),
    ).toEqual([]);
    await app.stepDone(`${opened.length} surfaces ouvertes, ${opened.filter((p) => p.closedByEscape).length} fermées par Escape`);
  }, 600_000);

  test("2. two at a time: Escape closes the one the browser draws in front", async () => {
    await app.step("Par paires : Escape ferme celle de devant");
    const ok = probes.filter((p) => p.opened && p.closedByEscape && p.z !== null && !p.leak.length).map((p) => p.id);
    const list: [string, string][] = [];
    for (const a of ok) for (const b of ok) if (a !== b) list.push([a, b]);
    // (bounded: ~150 pairs, spread over the list)
    const step = Math.max(1, Math.floor(list.length / 150));
    const chosen = list.filter((_, i) => i % step === 0);
    let n = 0;
    for (const [a, b] of chosen) {
      await app.progress(`${++n}/${chosen.length} ${a} + ${b}`);
      await app.js(`__bh.ui.open(${JSON.stringify(a)})`);
      await frames(2);
      await app.js(`__bh.ui.open(${JSON.stringify(b)})`);
      await frames(3);
      const s = await snap();
      if (!s.open.includes(a) || !s.open.includes(b)) {
        await clean(`${a}+${b}`);
        continue;
      }
      // (a picture of a few pairs: two surfaces up, before the Escape)
      if (pairs.length % 50 === 0) await app.shot(`${OUT}/pair-${pairs.length}-${a}+${b}.png`);
      const za = await app.js<number | null>(`__vx.z(${JSON.stringify(a)})`);
      const zb = await app.js<number | null>(`__vx.z(${JSON.stringify(b)})`);
      // (what the browser draws on top: the higher z; equal, the later in the page — b, opened second)
      const front = (za ?? 0) > (zb ?? 0) ? a : b;
      await app.press("Escape");
      await frames(3);
      // (a surface that leaves by a transition — the scenes' backdrop — given its time)
      await app.waitOptional(
        `__bh.ui.state().openSurfaces.filter((x) => [${JSON.stringify(a)}, ${JSON.stringify(b)}].includes(x)).length < 2`,
        1_500,
      );
      const after = await snap();
      const closed = [a, b].filter((x) => !after.open.includes(x));
      pairs.push({ a, b, front, closed, za, zb });
      await clean(`${a}+${b}`);
    }
    const extraOk = (p: (typeof pairs)[number]) =>
      p.closed.length === 2 && p.closed.includes(p.front) && p.closed.includes(COMPOSED[p.front] ?? "—");
    const wrong = pairs.filter((p) => !p.closed.includes(p.front) || (p.closed.length !== 1 && !extraOk(p)));
    for (const p of wrong) console.log(`  ✗ ${p.a} (z ${p.za}) + ${p.b} (z ${p.zb}): Escape closed [${p.closed}], in front ${p.front}`);
    console.log(`  ${pairs.length} pairs, ${wrong.length} wrong`);
    // UIX-4: Escape closes the surface in front, and only it
    expect(wrong.map((p) => `${p.a}+${p.b}: closed [${p.closed}], front ${p.front}`)).toEqual([]);
    await app.stepDone(`${pairs.length} paires, ${wrong.length} fausses`);
  }, 600_000);

  test("3. the modes: each change's real state is the one its steps' declared effects give", async () => {
    await app.step("Modes : effets réels");
    const seq: GameMode[] = ["photo", "free", "ship", "photo", "ship", "free", "ship", "free"];
    const keys: (keyof ModeState)[] = ["ship", "piloting", "spectating", "onFoot", "photo", "photoOver"];
    for (const to of seq) {
      const s = await app.js<ModeState>("__bh.mode.state()");
      const from = await app.js<string>("__bh.mode.get()");
      const p = planMode(s, to);
      const said = await app.js<string | null>(`__bh.mode.set(${JSON.stringify(to)})`);
      await app.waitOptional(`__bh.mode.get() === ${JSON.stringify("refused" in p ? from : to)}`, 10_000);
      await frames(3);
      const real = await app.js<ModeState>("__bh.mode.state()");
      if ("refused" in p) {
        modes.push({ from, to, refused: p.refused, diff: said ? [] : ["the page accepted a change the planner refuses"] });
        continue;
      }
      let want: ModeState | null = s;
      for (const step of p.steps) want = want && MODE_STEP_EFFECTS[step](want, { to });
      const diff = want
        ? keys.filter((k) => real[k] !== want![k]).map((k) => `${k}: real ${real[k]}, declared ${want![k]}`)
        : ["a step's effect says it fails"];
      if (said) diff.push(`refused by the page: ${said}`);
      modes.push({ from, to, diff });
      console.log(`  ${from} → ${to} [${p.steps}] ${diff.length ? `✗ ${diff.join("; ")}` : "✓"}`);
    }
    // MODE-R: runModeStep does what MODE_STEP_EFFECTS declares
    expect(modes.filter((m) => m.diff.length).map((m) => `${m.from}→${m.to}: ${m.diff.join("; ")}`)).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`${modes.length} changements de mode, ${modes.filter((m) => m.diff.length).length} écart(s)`);
  }, 180_000);

  test("4. the map view (M): each of its four tabs clicked for real, shown, and Escape closes the map from it", async () => {
    // (V10 lot 11 — the maps' pillar held to the page: the tab the player clicks is the one shown, or — not available here: the
    //  tactical map needs a jet's picture, the ground tabs a world — the 3D one, said; from every tab one Escape closes the map,
    //  nothing left open behind)
    await app.step("La carte : chaque onglet, Escape");
    await app.js(`__bh.mode.set("ship")`);
    await app.waitOptional(`__bh.mode.get() === "ship"`, 10_000);
    await frames(3);
    const shownTab = `(() => { for (const t of ["orbit", "globe", "map", "tac"]) if (document.querySelector('[data-testid="map-tab-' + t + '"]')?.classList.contains("on")) return t; return null; })()`;
    for (const tab of ["orbit", "globe", "map", "tac"]) {
      await app.progress(tab);
      await app.js(`__bh.ui.open("map-view")`);
      await frames(3);
      await app.click(`[data-testid="map-tab-${tab}"]`);
      await frames(3);
      const shown = await app.js<string | null>(shownTab);
      if (tab === "tac" || tab === "globe") await app.shot(`${OUT}/map-${tab}.png`);
      await app.press("Escape");
      await frames(3);
      const closedByEscape = !(await snap()).open.includes("map-view");
      const leak = await clean(`map-${tab}`);
      maps.push({ tab, shown, available: shown === tab, closedByEscape, leak });
      console.log(`  map ${tab}: shown ${shown}, Escape ${closedByEscape ? "✓" : "✗"}${leak.length ? `, LEFT OPEN ${leak}` : ""}`);
    }
    const judged = maps.map((m) => ({ tab: m.tab, ok: m.shown === m.tab || m.shown === "orbit" }));
    expect({
      "MAP-TABS": judged.filter((m) => !m.ok).map((m) => m.tab),
      "MAP-ESCAPE": maps.filter((m) => !m.closedByEscape || m.leak.length).map((m) => `${m.tab}: ${m.leak}`),
      "MAP-3D": maps.find((m) => m.tab === "orbit")?.shown,
    }).toEqual({ "MAP-TABS": [], "MAP-ESCAPE": [], "MAP-3D": "orbit" });
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`${maps.filter((m) => m.available).length}/4 onglets montrés ici, Escape ✓ depuis chacun`);
  }, 120_000);

  test("5. an ISS camera is the free camera's: refused from the ship's view, let go when the ship's view comes back", async () => {
    // (V10 lot 12 — the simulation graph's S-P3, a hand-written model until then: main.ts issCameraView refuses a ship flown,
    //  runModeStep's stopSpectator lets the camera go — the page's code, measured here)
    await app.step("Caméras de l'ISS : jamais sur le vaisseau");
    await app.js(`__bh.mode.set("ship")`);
    await app.waitOptional(`__bh.mode.get() === "ship"`, 10_000);
    const fromShip = await app.js<string | null>(`__bh.issCamera("sen-nadir")`);
    const shipAfterRefusal = await app.js<string>(`__bh.settings.issView`);
    await app.js(`__bh.mode.set("free")`);
    await app.waitOptional(`__bh.mode.get() === "free"`, 10_000);
    const fromFree = await app.js<string | null>(`__bh.issCamera("sen-nadir")`);
    await frames(3);
    const onFree = await app.js<string>(`__bh.settings.issView`);
    await app.shot(`${OUT}/iss-camera.png`);
    await app.js(`__bh.mode.set("ship")`);
    await app.waitOptional(`__bh.mode.get() === "ship"`, 10_000);
    await frames(3);
    const backOnShip = await app.js<string>(`__bh.settings.issView`);
    console.log(
      `  ISS camera: from the ship « ${fromShip} » (${shipAfterRefusal}); from the free camera ${fromFree ?? "ok"} (${onFree}); ship again: ${backOnShip}`,
    );
    expect({
      "ISS-SHIP": { refusedOnShip: !!fromShip && shipAfterRefusal === "off", backOnShip },
      reached: { fromFree, onFree },
    }).toEqual({ "ISS-SHIP": { refusedOnShip: true, backOnShip: "off" }, reached: { fromFree: null, onFree: "sen-nadir" } });
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`refusée depuis le vaisseau, rendue au retour du vaisseau`);
  }, 120_000);
});
