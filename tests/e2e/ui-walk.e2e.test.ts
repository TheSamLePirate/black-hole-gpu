// UI-STATE: it walks from the title, the pause and the Settings on purpose — they are the transitions' starts; each start is
// proved up before its trigger (isUp), and the game proved back in play (menusUp empty) before the next.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { CURRENT_UI_GRAPH } from "../../src/ui/graph/current";
import { App, E2E, stopServer } from "./lib/app";
import { menusUp } from "./lib/ui";

// The interface's transitions walked by their REAL triggers, in the real page (docs/PLAN-VERIFICATION-REELLE.md V11 — « les
// transitions de l'UI dans le même compte ») — class: contract. Each transition of the UI graph (src/ui/graph/current.ts, 60) has
// its recipe below: how its « from » is reached (the game, the title and its screens, the pause by the real Escape, the Settings,
// a panel, the F-35's wheel) and how its trigger is fired as a player fires it — the button clicked by the mouse (CDP, at its
// centre, proven to receive it; a top-bar button in its menu opened first), the key pressed, the drawer opened then its entry,
// the wheel's entry clicked. Its « to » is then looked for: its DOM anchor shown, or the registry/menus saying it is up. Nothing
// thrown on a miss: each outcome recorded — walked, or a hole with its reason —; tests/verify/ui-walk-coverage.test.ts counts
// them with the machines' edges (V11) and holds the holes to a dated baseline. A transition with no recipe fails the walk: the
// graph and the walk move together.
// What it learns: passing, which of the graph's transitions the page really does by its trigger (and which trigger the graph
// names wrong); failing (a JS error, a transition without a recipe), where. Report: remote-results/ui-walk/report.json, copied to
// docs/progress/verification/ui-walk.json. Duration: ~3 min.

const OUT = "remote-results/ui-walk";

interface Walk {
  id: string;
  from: string;
  to: string;
  trigger: string;
  reached: boolean;
  fired: string | null;
  shown: boolean;
  why?: string;
}

/** Where a transition starts. */
type Reach =
  | "game"
  | "title"
  | "title:more"
  | "title:foot"
  | "title:ship"
  | "title:plane"
  | "pause"
  | "settings"
  | "settings:controls"
  | "wheel:f35"
  | { surface: string }
  | { hole: string };
/** One step of its trigger. */
type Fire =
  | { click: string }
  | { key: string; shift?: boolean }
  | { hold: string; shift?: boolean }
  | { js: string }
  | { text: string }
  | { pause: string }
  | { wheel: string };
interface Recipe {
  reach: Reach;
  fire: Fire[];
  /** its phase: the game's free camera first, then the F-35's wheel, then what changes the mode (the airport) */
  phase?: 1 | 2 | 3;
}

const tid = (t: string) => `[data-testid="${t}"]`;
const R: Record<string, Recipe> = {
  "t-intro-title": { reach: { hole: "the intro is the cold start's — this walk boots into a scene (every boot e2e walks it)" }, fire: [] },
  "t-title-game": { reach: "title", fire: [{ click: tid("title-continue") }] },
  "t-title-settings": { reach: "title", fire: [{ click: tid("title-settings") }] },
  "t-title-scenes": { reach: "title:more", fire: [{ click: tid("title-act-more-scenes") }] },
  "t-title-editor": { reach: "title:more", fire: [{ click: tid("title-act-more-editor") }] },
  "t-title-net": { reach: "title:more", fire: [{ click: tid("title-act-more-network") }] },
  "t-title-controls": { reach: "title:more", fire: [{ click: tid("title-act-more-controls") }] },
  "t-title-bench": { reach: { hole: "its trigger starts a GPU benchmark run (the bench e2e's)" }, fire: [] },
  "t-title-atlas": { reach: "title:foot", fire: [{ click: tid("title-foot-atlas") }] },
  "t-title-airport": { reach: "title", fire: [{ click: tid("title-mode-airport") }], phase: 3 },
  "t-title-missions": { reach: "title:ship", fire: [{ click: tid("title-act-ship-missions") }] },
  "t-title-spacemissions": { reach: "title:ship", fire: [{ click: tid("title-act-ship-campaign") }] },
  "t-title-spacechallenges": { reach: "title:ship", fire: [{ click: tid("title-act-ship-challenges") }] },
  "t-title-school": { reach: "title:ship", fire: [{ click: tid("title-act-ship-school") }] },
  "t-title-challenges": { reach: "title:plane", fire: [{ click: tid("title-tab-challenges") }] },
  "t-game-pause": { reach: "game", fire: [{ key: "Escape" }] },
  "t-pause-title": { reach: "pause", fire: [{ click: tid("pause-title") }] },
  "t-pause-settings": { reach: "pause", fire: [{ pause: "settings" }] },
  "t-pause-controls": { reach: "pause", fire: [{ pause: "controls" }] },
  "t-pause-net": { reach: "pause", fire: [{ click: tid("pause-network") }] },
  "t-pause-views": { reach: "pause", fire: [{ pause: "views" }] },
  "t-settings-lab": { reach: "settings", fire: [{ click: tid("settings-lab") }] },
  "t-settings-controls": { reach: "settings:controls", fire: [{ click: tid("settings-keys") }] },
  "t-settings-pads": { reach: "settings:controls", fire: [{ click: tid("settings-pads") }] },
  "t-game-tars": { reach: "game", fire: [{ click: tid("topbar-tars") }] },
  "t-game-visual-assist": { reach: "game", fire: [{ js: `__bh.ui.open("visual-assist")` }] },
  "t-game-camera": { reach: "game", fire: [{ click: "#btn-camera" }] },
  "t-game-gis": { reach: "game", fire: [{ click: "#btn-gis" }] },
  "t-gis-photo-view": {
    reach: { hole: "from the GIS panel with a photo imported (PLAN-DRONE-AAA D3) — walked by its real click in e2e drone-photos" },
    fire: [],
  },
  "t-game-atlas": { reach: "game", fire: [{ click: "#btn-atlas" }] },
  "t-game-skyevents": { reach: "game", fire: [{ click: "#btn-skyevents" }] },
  "t-skyevents-live": { reach: { hole: "the sky's events refuse the free camera in space: stand on the Earth first" }, fire: [] },
  "t-game-observe": { reach: "game", fire: [{ click: "#btn-observe" }] },
  "t-game-multiexp": { reach: "game", fire: [{ click: "#btn-multiexposure" }] },
  "t-game-place": { reach: "game", fire: [{ click: "#btn-place" }] },
  "t-game-scenes": { reach: "game", fire: [{ click: "#btn-scenes" }] },
  "t-game-weather": { reach: "game", fire: [{ click: "#btn-weather" }] },
  "t-game-eclipses": { reach: "game", fire: [{ click: "#btn-eclipses" }] },
  "t-game-sky": { reach: "game", fire: [{ click: "#btn-sky" }] },
  "t-game-music": { reach: "game", fire: [{ click: "#btn-music" }] },
  "t-game-sound": { reach: "game", fire: [{ click: "#btn-mixer" }] },
  "t-game-render": { reach: "game", fire: [{ click: "#btn-render" }] },
  "t-render-preview": { reach: { hole: "its « to » comes when a render finishes (the Studio's e2e)" }, fire: [] },
  "t-game-help": { reach: "game", fire: [{ click: "#btn-help" }] },
  "t-game-settings": { reach: "game", fire: [{ click: "#btn-settings" }] },
  "t-game-tools": { reach: "game", fire: [{ key: "F10" }] },
  "t-game-obc": { reach: "game", fire: [{ key: "F11" }] },
  "t-game-loads-debug": { reach: "game", fire: [{ key: "F10", shift: true }] },
  "t-game-time": { reach: "game", fire: [{ click: tid("time-open") }] },
  "t-game-warp": { reach: "game", fire: [{ click: ".tp-warp" }] },
  "t-game-photo": { reach: "game", fire: [{ key: "F4" }] },
  "t-game-telescope": { reach: "game", fire: [{ key: "KeyY" }] },
  "t-game-wheel": { reach: "game", fire: [{ hold: "Tab" }], phase: 2 },
  "t-game-scanner-wheel": { reach: "game", fire: [{ hold: "IntlBackslash", shift: true }], phase: 2 },
  "t-game-fc": { reach: "game", fire: [{ key: "KeyO" }] },
  "t-game-map": { reach: "game", fire: [{ key: "KeyM" }] },
  "t-wheel-hub": { reach: "wheel:f35", fire: [{ wheel: "Prepare a flight" }], phase: 2 },
  "t-wheel-route": { reach: "wheel:f35", fire: [{ wheel: "Flight plan" }], phase: 2 },
  "t-wheel-fleet": { reach: "wheel:f35", fire: [{ wheel: "Fleet management" }], phase: 2 },
  "t-wheel-missionmap": { reach: "wheel:f35", fire: [{ wheel: "Mission map" }], phase: 2 },
  "t-wheel-missionplan": { reach: "wheel:f35", fire: [{ wheel: "Mission plan" }], phase: 2 },
  "t-wheel-replay": { reach: "wheel:f35", fire: [{ wheel: "Replay" }], phase: 2 },
  "t-wheel-photo": { reach: "wheel:f35", fire: [{ wheel: "Photo" }], phase: 2 },
  "t-wheel-views": { reach: "wheel:f35", fire: [{ wheel: "Views of exception" }], phase: 2 },
  // (its data come in first: a few seconds the first time)
  "t-scenes-soho": {
    reach: { surface: "scenes" },
    fire: [
      { click: tid("scene-SOHO: thirty years before the Sun") },
      {
        js: "new Promise((r) => { const t0 = performance.now(); const f = () => (__bh.soho.tour.state().on || performance.now() - t0 > 25000 ? r(1) : setTimeout(f, 100)); f(); })",
      },
    ],
  },
  "t-challenges-brief": { reach: { surface: "challenge-panel" }, fire: [{ text: "Briefing" }] },
};

/** A surface's anchor shown: an id, a data-testid, a class, or a class of <body> (the map's « map-open »). */
const SHOWN = `(a) => {
  if (document.body.classList.contains(a)) return true;
  const el = document.getElementById(a) || document.querySelector('[data-testid="' + a + '"]') || document.querySelector("." + CSS.escape(a));
  if (!el || el.closest("[hidden]")) return false;
  const cs = getComputedStyle(el);
  return el.getClientRects().length > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
}`;

/** A visible button by the start of its text, marked to be clicked (the wheel's entries, « Briefing »). */
const MARK_TEXT = `(w) => {
  const vis = (e) => e && !e.closest("[hidden]") && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const low = w.toLowerCase();
  document.querySelectorAll("[data-vx-hit]").forEach((e) => e.removeAttribute("data-vx-hit"));
  const all = [...document.querySelectorAll("button, [role=button], [role=menuitem], .rw-item, .rw-label, a, li")].filter(vis);
  const el = all.find((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().toLowerCase().startsWith(low))
    || all.find((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().toLowerCase().includes(low));
  if (!el) return false;
  el.setAttribute("data-vx-hit", "1");
  return true;
}`;

describe.skipIf(!E2E)("ui-walk: the interface graph's transitions by their real triggers", () => {
  let app: App;
  const walks: Walk[] = [];
  let baseline: string[] = [];
  const frames = (n = 3) =>
    app.js(
      `new Promise((r) => { let k = ${n}; const f = () => (--k <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
    );
  const anchorOf = (id: string) => CURRENT_UI_GRAPH.surfaces.find((s) => s.id === id)?.domAnchor ?? id;
  /** a node up: its anchor shown, or the registry or the menus saying so */
  const isUp = (id: string) =>
    app.js<boolean>(`(() => {
      const id = ${JSON.stringify(id)}, m = __bh.menu.state();
      if (id === "game") return m.title === null && m.pause === null && m.settings === null;
      if (id === "title") return m.title !== null;
      if (id === "pause") return m.pause !== null;
      if (id === "player-settings") return m.settings !== null;
      if (__bh.ui.state().openSurfaces.includes(id)) return true;
      return (${SHOWN})(${JSON.stringify(anchorOf(id))});
    })()`);

  /** Back to the game in play: Escape while something is stacked, the registry's close for what was not there at the start, the
   *  title left by its « continue ». */
  async function toGame() {
    for (let i = 0; i < 6; i++) {
      const m = await app.js<{ esc: number; pause: boolean; settings: boolean }>(
        `(() => { const m = __bh.menu.state(); return { esc: __bh.ui.escape().length, pause: m.pause !== null, settings: m.settings !== null }; })()`,
      );
      if (!m.esc && !m.pause && !m.settings) break;
      await app.press("Escape");
      await frames();
    }
    await app.js(
      `(() => { for (const id of __bh.ui.state().openSurfaces) if (!${JSON.stringify(baseline)}.includes(id)) try { __bh.ui.close(id); } catch {} return 1; })()`,
    );
    await frames();
    if (await app.js<boolean>(`__bh.menu.state().title !== null`)) {
      if (await app.js<boolean>(`!!document.querySelector('[data-testid="title-continue"]')`)) await app.click(tid("title-continue"));
      else await app.js(`(() => { try { __bh.ui.close("title"); } catch {} return 1; })()`);
      await frames(6);
    }
    for (let i = 0; i < 3 && (await app.js<boolean>(`__bh.menu.state().pause !== null`)); i++) {
      await app.press("Escape");
      await frames();
    }
  }

  /** The transition's « from » reached — or why not. */
  async function reach(r: Reach): Promise<string | null> {
    await toGame();
    if ((await menusUp(app)).length) return `the game not back in play: ${(await menusUp(app)).join(", ")}`;
    if (typeof r === "object" && "hole" in r) return r.hole;
    if (r === "game") return null;
    if (r === "pause") {
      await app.press("Escape");
      await frames();
      return (await isUp("pause")) ? null : "Escape did not pause";
    }
    if (r.toString().startsWith("title")) {
      const mode = r === "title:foot" ? `"foot"` : r === "title:ship" ? `"ship"` : r === "title:plane" ? `"plane"` : "";
      await app.js(`__bh.menu.title(${mode})`);
      await frames(4);
      if (r === "title:more") {
        await app.click(tid("title-more"));
        await frames(4);
      }
      return (await isUp("title")) ? null : "the title did not open";
    }
    if (r === "settings" || r === "settings:controls") {
      await app.js(`__bh.menu.settings(${r === "settings:controls" ? `"controls"` : ""})`);
      await frames(4);
      return (await isUp("player-settings")) ? null : "the Settings did not open";
    }
    if (r === "wheel:f35") {
      await app.js(`__bh.ui.open("radial-wheel")`);
      await frames(4);
      return (await isUp("radial-wheel")) ? null : "the wheel did not open";
    }
    const id = (r as { surface: string }).surface;
    const o = await app.js<{ refused?: string }>(
      `(() => { try { const r = __bh.ui.open(${JSON.stringify(id)}); return { refused: r.refused }; } catch (e) { return { refused: String(e) }; } })()`,
    );
    await frames(4);
    return (await isUp(id)) ? null : `« ${id} » did not open${o.refused ? `: ${o.refused}` : ""}`;
  }

  /** One step of the trigger, as a player does it: what was done (null: nothing to do it on). */
  async function fire(f: Fire, to: string): Promise<string | null> {
    if ("click" in f) {
      if (!(await app.js<boolean>(`!!document.querySelector(${JSON.stringify(f.click)})`))) return null;
      await app.click(f.click);
      return `click ${f.click}`;
    }
    if ("key" in f) {
      await app.press(f.key, undefined, { shift: f.shift });
      return `key ${f.key}`;
    }
    if ("hold" in f) {
      let seen = false;
      await app.hold(
        f.hold,
        500,
        async () => {
          await frames(4);
          seen = await isUp(to);
        },
        { shift: f.shift },
      );
      // (a wheel lives while its key is down: seen then is its arrival — its release does its sector and closes it. Until 18 Dec
      // 2026 that sight was dropped and only the check after the release counted: the Tab wheel a hole for a wheel that opened)
      return seen ? `held ${f.hold} (up while held)` : `held ${f.hold} (not seen while held)`;
    }
    if ("js" in f) {
      await app.js(f.js);
      return `js ${f.js}`;
    }
    if ("wheel" in f) return wheelPick(f.wheel);
    if ("text" in f) {
      if (!(await app.js<boolean>(`(${MARK_TEXT})(${JSON.stringify(f.text)})`))) return null;
      await app.click("[data-vx-hit]");
      return `click « ${f.text} »`;
    }
    // (a pause entry in a drawer: each group opened until it is there)
    const want = tid(`pause-${f.pause}`);
    const groups = await app.js<string[]>(`[...document.querySelectorAll('[data-testid^="pause-group-"]')].map((b) => b.dataset.testid)`);
    for (const g of ["", ...groups]) {
      if (g) {
        await app.click(tid(g));
        await frames(3);
      }
      if (
        await app.js<boolean>(
          `!!document.querySelector(${JSON.stringify(want)}) && document.querySelector(${JSON.stringify(want)}).getClientRects().length > 0`,
        )
      ) {
        await app.click(want);
        return `drawer ${g || "-"} › pause-${f.pause}`;
      }
    }
    return null;
  }

  /** The wheel's labels now: their text (« ▸ » a sub-wheel) and centre. */
  const wheelLabels = () =>
    app.js<{ text: string; x: number; y: number }[]>(
      `[...document.querySelectorAll(".rw-root .rw-label")].map((l) => { const b = l.getBoundingClientRect(); return { text: (l.textContent || "").trim(), x: b.left + b.width / 2, y: b.top + b.height / 2 }; })`,
    );
  /** A sector pointed and clicked as the mouse does (the wheel picks the sector the pointer is in; its label is not a button). */
  async function clickAt(x: number, y: number) {
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await frames(2);
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await frames(3);
  }
  /** A wheel's entry by its label: on the wheel open, or in one of its sub-wheels (each opened from a fresh wheel). */
  async function wheelPick(label: string): Promise<string | null> {
    const low = label.toLowerCase();
    const find = async () => (await wheelLabels()).find((l) => l.text.toLowerCase().startsWith(low));
    const here = await find();
    if (here) {
      await clickAt(here.x, here.y);
      return `wheel › ${here.text}`;
    }
    const subs = (await wheelLabels()).filter((l) => l.text.endsWith("▸")).map((l) => l.text);
    for (const s of subs) {
      const top = (await wheelLabels()).find((l) => l.text === s);
      if (!top) continue;
      await clickAt(top.x, top.y);
      const hit = await find();
      if (hit) {
        await clickAt(hit.x, hit.y);
        return `wheel › ${s} › ${hit.text}`;
      }
      // (not in this one: a fresh wheel for the next)
      await app.js(`(() => { try { __bh.ui.close("radial-wheel"); } catch {} return 1; })()`);
      await frames(2);
      await app.js(`__bh.ui.open("radial-wheel")`);
      await frames(4);
    }
    return null;
  }

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps(["Caméra libre sur la Terre", "Chaque transition par son déclencheur"]);
    app.estimate(200);
    await app.step("Caméra libre sur la Terre");
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await app.js(`__bh.mode.set("free")`);
    await app.waitFor(`document.body.dataset.mode === "free"`, 15_000);
    baseline = await app.js<string[]>(`__bh.ui.state().openSurfaces`);
    await toGame();
    await app.stepDone(`caméra libre, ${baseline.length} surface(s) ouverte(s) au départ`);
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ walks, errors: app?.cdp.errors ?? [] }, null, 1));
    try {
      copyFileSync(`${OUT}/report.json`, "docs/progress/verification/ui-walk.json");
    } catch {}
    app?.close();
    stopServer();
  });

  test("every transition: from reached, trigger fired as a player does, to shown — recorded", async () => {
    await app.step("Chaque transition par son déclencheur");
    const all = CURRENT_UI_GRAPH.transitions;
    const missing = all.filter((t) => !R[t.id]).map((t) => t.id);
    expect(missing).toEqual([]);
    const order = [...all].sort((a, b) => (R[a.id]!.phase ?? 1) - (R[b.id]!.phase ?? 1));
    let n = 0;
    let phase = 1;
    for (const t of order) {
      const rc = R[t.id]!;
      await app.progress(`${++n}/${all.length} ${t.id}`);
      if ((rc.phase ?? 1) !== phase) {
        phase = rc.phase ?? 1;
        await toGame();
        // (the F-35's wheel: the plane mode, a jet flown)
        if (phase === 2) {
          await app.js(`__bh.mode.set("plane")`);
          await app.waitOptional(`document.body.dataset.mode === "plane"`, 20_000);
          await frames(10);
        }
      }
      const w: Walk = { id: t.id, from: t.from, to: t.to, trigger: t.trigger, reached: false, fired: null, shown: false };
      walks.push(w);
      const why = await reach(rc.reach);
      if (why) {
        w.why = why;
        continue;
      }
      w.reached = true;
      for (const f of rc.fire) {
        let done: string | null = null;
        try {
          done = await fire(f, t.to);
        } catch (e) {
          w.why = `${JSON.stringify(f)}: ${String(e).slice(0, 160)}`;
          break;
        }
        if (!done) {
          w.why = `no ${JSON.stringify(f)} on the screen`;
          break;
        }
        w.fired = w.fired ? `${w.fired}; ${done}` : done;
        if (done.endsWith("(up while held)")) w.shown = true;
        await frames(3);
      }
      if (w.why) continue;
      for (let i = 0; i < 12 && !w.shown; i++) {
        w.shown = await isUp(t.to);
        if (!w.shown) await frames(3);
      }
      if (!w.shown) w.why = `« ${t.to} » (${anchorOf(t.to)}) not up after ${w.fired}`;
    }
    await toGame();
    const walked = walks.filter((w) => w.shown);
    console.log(
      `  ${walked.length}/${walks.length} walked by their trigger` +
        walks
          .filter((w) => !w.shown)
          .map((w) => `\n    hole ${w.id}: ${w.why}`)
          .join(""),
    );
    await app.stepDone(`${walked.length}/${walks.length} parcourues`);
    expect(walks.length).toBe(all.length);
    expect(app.cdp.errors).toEqual([]);
  }, 900_000);
});
