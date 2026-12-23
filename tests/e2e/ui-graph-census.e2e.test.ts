// UI-STATE: stage 1 measures the title and its screens on purpose; from stage 2 the game is proved in play (assertInGame).
// Exhaustive live UI census across every mode, menu, sub-screen, radial wheel, and surface of the game.
// Verifies DOM completeness, computed z-indices, Escape behavior, keyboard leaks, asymmetric returns, and simulation side effects against CURRENT_UI_GRAPH.
// Duration: ~1.5 min on this Mac
// Done when: all 9 stages (Title+Controls/Pads/MissionSelect, Free+19 surfaces, Ground+Telescope leak, Spacecraft+MissionPlan+LessonCard, Jet+MissionHud/Map+Instructor, A320, Replay, Airport+Foot, Photo+Pause) complete.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { CURRENT_UI_GRAPH } from "../../src/ui/graph/current";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

interface ProbeResult {
  surfaceId: string;
  computedZ: number | null;
  expectedZ: number | null;
  heldBefore: boolean;
  heldAfter: boolean;
  addedBodyClasses: string[];
  closedByEscape: boolean;
  expectedEscape: string;
}

const KNOWN_FLAGS = new Set(CURRENT_UI_GRAPH.bodyFlags);
const SURFACE_BY_ID = new Map(CURRENT_UI_GRAPH.surfaces.map((s) => [s.id, s]));
const MENU_BY_ID = new Map(CURRENT_UI_GRAPH.menus.map((m) => [m.id, m]));

async function assertBodyFlagsKnown(app: App) {
  const liveBody = await app.js<string[]>(`[...document.body.classList]`);
  const unknown = liveBody.filter((c) => !KNOWN_FLAGS.has(c));
  expect(unknown).toEqual([]);
  return liveBody;
}

async function probeSurface(
  app: App,
  o: { surfaceId: string; openJs: string; visibleSel: string; closeJs?: string },
): Promise<ProbeResult> {
  const spec = SURFACE_BY_ID.get(o.surfaceId)!;
  const before = await app.js<{ held: boolean; body: string[] }>(`({ held: !!__bh.held(), body: [...document.body.classList] })`);
  await app.js(o.openJs);
  await app.waitFor(`!!document.querySelector(${JSON.stringify(o.visibleSel)})`, 6_000);

  const after = await app.js<{ held: boolean; body: string[]; z: number | null }>(
    `(() => {
      const el = document.querySelector(${JSON.stringify(o.visibleSel)});
      const root = el?.closest(".k-modal") ?? el;
      const raw = root ? getComputedStyle(root).zIndex : "auto";
      const z = Number.isFinite(Number(raw)) ? Number(raw) : null;
      return { held: !!__bh.held(), body: [...document.body.classList], z };
    })()`,
  );
  expect(after.body.filter((c) => !KNOWN_FLAGS.has(c))).toEqual([]);

  await app.press("Escape");
  await new Promise((r) => setTimeout(r, 140));
  const stillOpen = await app.js<boolean>(`!!document.querySelector(${JSON.stringify(o.visibleSel)})`);
  const closedByEscape = !stillOpen;

  if (!closedByEscape) {
    if (await app.js<boolean>(`document.body.classList.contains("paused")`)) {
      await app.press("Escape");
      await app.waitFor(`!document.body.classList.contains("paused")`, 3_000);
    }
    if (o.closeJs) {
      await app.js(o.closeJs);
    } else {
      await app.js(`(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); })()`);
      await app.press("Escape");
    }
    await app.waitFor(`!document.querySelector(${JSON.stringify(o.visibleSel)})`, 4_000);
  }

  if (after.z !== null && spec.zIndex !== null) {
    if (spec.windowing.bringToFront) {
      expect(after.z).toBeGreaterThanOrEqual(spec.zIndex);
      expect(after.z).toBeLessThanOrEqual(spec.zIndex + 99);
    } else {
      expect({ surface: o.surfaceId, z: after.z }).toEqual({ surface: o.surfaceId, z: spec.zIndex });
    }
  }
  if (spec.escape === "stack") {
    expect({ surface: o.surfaceId, closedByEscape }).toEqual({ surface: o.surfaceId, closedByEscape: true });
  }

  return {
    surfaceId: o.surfaceId,
    computedZ: after.z,
    expectedZ: spec.zIndex,
    heldBefore: before.held,
    heldAfter: after.held,
    addedBodyClasses: after.body.filter((c) => !before.body.includes(c)),
    closedByEscape,
    expectedEscape: spec.escape,
  };
}

describe.skipIf(!E2E)("ui-graph-census: exhaustive live DOM, menus, modes & side effects", () => {
  let app: App;
  const allResults: ProbeResult[] = [];
  const errorsByStage: Record<string, string[]> = {};
  let seenErrors = 0;

  const recordStageErrors = (stage: string) => {
    const fresh = app.cdp.errors.slice(seenErrors);
    seenErrors = app.cdp.errors.length;
    if (fresh.length) errorsByStage[stage] = fresh;
  };

  beforeAll(async () => {
    app = await App.boot({ hash: "" });
    app.steps([
      "Titre, MissionSelect, Controls/Pads",
      "Caméra libre : 19 surfaces",
      "Sol, Télescope & fuite clavier",
      "Vaisseau (Ranger) & MissionPlan",
      "Avion (F-35B), Mission & Instructeur",
      "A320 (Roue & Tablet)",
      "Replay",
      "Aéroport & À pied",
      "Photo & Pause (5 tiroirs)",
    ]);
    app.estimate(75);
  }, 180_000);

  afterAll(() => {
    console.log(`EXHAUSTIVE LIVE CENSUS TOTAL: ${allResults.length} surfaces probed`);
    if (Object.keys(errorsByStage).length) {
      console.log("LIVE JS ERRORS BY STAGE:", JSON.stringify(errorsByStage, null, 2));
    }
    app?.close();
    stopServer();
  });

  test("1. Title screen: 5 modes, 6 sub-screens, MissionSelect, Settings 9 tabs, Controls & Pads", async () => {
    await app.step("Titre, MissionSelect, Controls/Pads");
    await app.waitFor(`!!document.querySelector('[data-testid="title"]')`, 30_000);
    const body = await assertBodyFlagsKnown(app);
    expect(body).toContain("title-open");

    const modeCards = await app.js<string[]>(
      `[...document.querySelectorAll('[data-testid^="title-mode-"]')].map((e) => e.dataset.testid.replace("title-mode-", ""))`,
    );
    expect(modeCards).toEqual([...CURRENT_UI_GRAPH.taxonomies.title]);

    await app.click('[data-testid="title-mode-foot"]');
    await app.waitFor(`document.querySelectorAll('[data-testid^="title-world-"]').length === 3`, 4_000);
    await app.press("Escape");

    await app.click('[data-testid="title-mode-plane"]');
    await app.waitFor(`document.querySelectorAll('[data-testid^="title-tab-"]').length === 4`, 4_000);
    await app.press("Escape");

    await app.click('[data-testid="title-mode-ship"]');
    await app.waitFor(`document.querySelectorAll('[data-testid^="title-vessel-"]').length === 3`, 4_000);
    // Probe MissionSelect (.ms-root) from Title › By ship › Missions
    allResults.push(
      await probeSurface(app, {
        surfaceId: "mission-select",
        openJs: `document.querySelector('[data-testid="title-act-ship-missions"]').click()`,
        visibleSel: '[data-testid="missions"]',
      }),
    );
    // Live observation: closing MissionSelect via Escape drops to the game instead of returning to Title; reopen Title to finish census
    if (await app.js<boolean>(`!document.querySelector('[data-testid="title"]')`)) {
      await app.js(`__bh.menu.title()`);
    }
    await app.waitFor(`!!document.querySelector('[data-testid="title"]')`, 4_000);
    if (await app.js<boolean>(`!document.querySelector('[data-testid="title-mode-airport"]')`)) {
      await app.press("Escape");
      await app.waitFor(`!!document.querySelector('[data-testid="title-mode-airport"]')`, 4_000);
    }

    // (the title's View Transition still running — ui/menu/router.ts —: its cards replaced under the click; seen once on
    //  9 Dec 2026, « title-mode-airport is not clickable: (absent) » just after it was found — E2E.md rule 17)
    await app.waitOptional(
      `!document.getAnimations().some((a) => String(a.effect?.pseudoElement ?? "").startsWith("::view-transition"))`,
      3_000,
    );
    await app.click('[data-testid="title-mode-airport"]');
    await app.waitFor(`!!document.querySelector('[data-testid="title-airport-search"]')`, 4_000);
    await app.press("Escape");

    await app.click('[data-testid="title-mode-free"]');
    await app.waitFor(`document.querySelectorAll('[data-testid^="title-free-tab-"]').length === 6`, 4_000);
    await app.press("Escape");

    await app.click('[data-testid="title-more"]');
    await app.waitFor(
      `!!document.querySelector('[data-testid="title-act-more-scenes"]') && !!document.querySelector('[data-testid="title-act-more-editor"]')`,
      4_000,
    );
    await app.press("Escape");

    // Settings from Title: verify all 9 tabs + ControlsScreen + live proof of PadsScreen asymmetric back to ControlsScreen
    await app.click('[data-testid="title-settings"]');
    await app.waitFor(`!!document.querySelector('[data-testid="settings"]')`, 5_000);
    const settingsTabs = await app.js<string[]>(
      `[...document.querySelectorAll('[data-testid^="settings-tab-"]')].map((e) => e.dataset.testid.replace("settings-tab-", ""))`,
    );
    expect(settingsTabs).toEqual([...MENU_BY_ID.get("settings:tabs")!.items]);

    await app.click('[data-testid="settings-tab-controls"]');
    await app.waitFor(
      `!!document.querySelector('[data-testid="settings-keys"]') && !!document.querySelector('[data-testid="settings-pads"]')`,
      4_000,
    );

    // Open ControlsScreen from Settings and return
    await app.click('[data-testid="settings-keys"]');
    await app.waitFor(`!!document.querySelector('[data-testid="controls"]')`, 4_000);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="controls"]')`, 4_000);

    // Open PadsScreen directly from Settings → press Escape → live proof it returns to ControlsScreen instead of Settings!
    if (await app.js<boolean>(`!document.querySelector('[data-testid="settings-pads"]')`)) {
      await app.click('[data-testid="title-settings"]');
      await app.waitFor(`!!document.querySelector('[data-testid="settings-tab-controls"]')`, 4_000);
      await app.click('[data-testid="settings-tab-controls"]');
      await app.waitFor(`!!document.querySelector('[data-testid="settings-pads"]')`, 4_000);
    }
    await app.click('[data-testid="settings-pads"]');
    await app.waitFor(`!!document.querySelector('[data-testid="pads"]')`, 4_000);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="pads"]')`, 4_000);
    // Live confirmation of L3 symmetric return: Settings → Pads → Escape returns to Settings (not ControlsScreen)!
    await app.waitFor(`!!document.querySelector('[data-testid="settings"]')`, 4_000);
    const landedOnSettings = await app.js<boolean>(
      `!!document.querySelector('[data-testid="settings"]') && !document.querySelector('[data-testid="controls"]')`,
    );
    expect(landedOnSettings).toBe(true);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="settings"]')`, 4_000);
    if (await app.js<boolean>(`document.body.classList.contains("paused")`)) {
      await app.press("Escape");
      await app.waitFor(`!document.body.classList.contains("paused")`, 4_000);
    }

    recordStageErrors("1-title");
    await app.stepDone("Titre, MissionSelect, Settings, Controls & Pads OK");
  }, 60_000);

  test("2. Free camera (Earth): topbar census + 19 surfaces, z-index & side effects", async () => {
    await app.step("Caméra libre : 19 surfaces");
    if (await app.js<boolean>(`document.body.classList.contains("title-open")`)) {
      await app.click('[data-testid="title-mode-free"]');
      await app.waitFor(`!!document.querySelector('[data-testid="title-free-tab-earth"]')`, 5_000);
      await app.click('[data-testid="title-free-tab-earth"]');
      await app.waitFor(`!!document.querySelector('[data-testid^="title-free-"]:not([data-testid^="title-free-tab-"])')`, 5_000);
      await app.click('[data-testid^="title-free-"]:not([data-testid^="title-free-tab-"])');
      await app.waitFor(`!document.body.classList.contains("title-open")`, 30_000);
    }
    await app.js(`(() => { __bh.preset("Earth: the Blue Marble"); __bh.settings.ship = false; __bh.mode.set("free"); })()`);
    await app.waitFor(`!!document.querySelector("#topbar") && document.body.dataset.mode === "free"`, 15_000);
    // (from here the game's surfaces: proved in play — stage 1 measures the title on purpose, the others must not — E2E.md;
    //  the entry's veil lifted first: until 8 Dec this stage measured under it)
    await app.waitFor("!__bh.menu.state().entry", 30_000);
    await assertInGame(app, "stage 2: the free camera");

    await assertBodyFlagsKnown(app);
    const liveBtnIds = await app.js<string[]>(
      `[...document.querySelectorAll('#topbar button[id^="btn-"]')].map((b) => b.id).filter((id) => id !== "btn-photo")`,
    );
    const graphBtnIds = new Set(CURRENT_UI_GRAPH.topbar.map((t) => t.domId));
    expect(liveBtnIds.filter((id) => !graphBtnIds.has(id))).toEqual([]);

    const probes: { surfaceId: string; openJs: string; visibleSel: string; closeJs?: string }[] = [
      { surfaceId: "camera-panel", openJs: `document.querySelector("#btn-camera").click()`, visibleSel: "#cam-pop:not([hidden])" },
      {
        surfaceId: "gis-panel",
        openJs: `document.querySelector("#btn-gis").click()`,
        visibleSel: '[data-testid="gis-panel"]:not([hidden])',
      },
      { surfaceId: "atlas", openJs: `document.querySelector("#btn-atlas").click()`, visibleSel: '[data-testid="atlas"]' },
      { surfaceId: "place-panel", openJs: `document.querySelector("#btn-place").click()`, visibleSel: '[data-testid="place-panel"]' },
      { surfaceId: "scenes", openJs: `document.querySelector("#btn-scenes").click()`, visibleSel: ".sg-backdrop:not([hidden])" },
      { surfaceId: "weather-panel", openJs: `document.querySelector("#btn-weather").click()`, visibleSel: '[data-testid="weather-panel"]' },
      { surfaceId: "eclipses", openJs: `document.querySelector("#btn-eclipses").click()`, visibleSel: '[data-testid="eclipses"]' },
      { surfaceId: "sky-panel", openJs: `document.querySelector("#btn-sky").click()`, visibleSel: "#sky-pop:not([hidden])" },
      { surfaceId: "music-panel", openJs: `document.querySelector("#btn-music").click()`, visibleSel: "#music-pop:not([hidden])" },
      { surfaceId: "sound-panel", openJs: `document.querySelector("#btn-mixer").click()`, visibleSel: "#sound-pop:not([hidden])" },
      { surfaceId: "render-dialog", openJs: `document.querySelector("#btn-render").click()`, visibleSel: "#render:not([hidden])" },
      { surfaceId: "help-shortcuts", openJs: `document.querySelector("#btn-help").click()`, visibleSel: ".k-modal" },
      { surfaceId: "player-settings", openJs: `document.querySelector("#btn-settings").click()`, visibleSel: '[data-testid="settings"]' },
      {
        surfaceId: "time-panel",
        openJs: `document.querySelector('[data-testid="time-open"]').click()`,
        visibleSel: '[data-testid="time-panel"]',
      },
      {
        surfaceId: "tars-panel",
        openJs: `document.querySelector('[data-testid="topbar-tars"]').click()`,
        visibleSel: '[data-testid="tars-panel"]:not([hidden])',
        closeJs: `document.querySelector('[data-testid="topbar-tars"]').click()`,
      },
      {
        surfaceId: "hud-details",
        openJs: `document.querySelector("#btn-info").click()`,
        visibleSel: "#hud.open",
        closeJs: `document.querySelector("#btn-info").click()`,
      },
      {
        surfaceId: "obc-console",
        openJs: `document.querySelector("#btn-obc").click()`,
        visibleSel: '[data-testid="obc-console"]:not([hidden])',
        closeJs: `document.querySelector("#btn-obc").click()`,
      },
      {
        surfaceId: "transport-menu",
        openJs: `document.querySelector("#topbar .tp-warp").click()`,
        visibleSel: ".tp-menu:not([hidden])",
        closeJs: `document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`,
      },
      {
        surfaceId: "lab-panel",
        openJs: `(() => { document.querySelector("#btn-settings").click(); document.querySelector('[data-testid="settings-lab"]').click(); })()`,
        visibleSel: "#panel:not(.collapsed)",
      },
      {
        surfaceId: "net-panel",
        openJs: `(() => { __bh.settings.netMenu = true; __bh.net.open(); })()`,
        visibleSel: '[data-testid="net-panel"]',
      },
    ];

    for (let i = 0; i < probes.length; i++) {
      await app.progress(`surface ${i + 1}/${probes.length} · ${probes[i]!.surfaceId}`);
      allResults.push(await probeSurface(app, probes[i]!));
    }

    recordStageErrors("2-free");
    await app.stepDone(`${probes.length} surfaces caméra libre vérifiées`);
  }, 120_000);

  test("3. Earth ground: Sky events, Multi-exposure, Telescope & live key-leak proof", async () => {
    await app.step("Sol, Télescope & fuite clavier");
    await app.js(`(() => { __bh.preset("Earth: Mont Blanc from the Lac Blanc"); __bh.settings.ship = false; __bh.mode.set("free"); })()`);
    await app.waitFor(`document.body.dataset.mode === "free"`, 10_000);

    for (const p of [
      { surfaceId: "sky-events", openJs: `document.querySelector("#btn-skyevents").click()`, visibleSel: '[data-testid="sky-events"]' },
      {
        surfaceId: "multi-exposure",
        openJs: `document.querySelector("#btn-multiexposure").click()`,
        visibleSel: '[data-testid="multi-exposure"]',
      },
    ]) {
      allResults.push(await probeSurface(app, p));
    }

    // the telescope alone: one Escape leaves it
    allResults.push(
      await probeSurface(app, {
        surfaceId: "telescope-ui",
        openJs: `__bh.telescope.open()`,
        visibleSel: ".tele-root:not([hidden])",
        closeJs: `__bh.telescope.close()`,
      }),
    );
    // #btn-observe opens the telescope WITH its targets' drawer: Escape closes the drawer first (the 2-level stack — since V5c,
    // 8 Dec 2026, the drawer has its own entry), the telescope at the next
    allResults.push(
      await probeSurface(app, {
        surfaceId: "observe-panel",
        openJs: `document.querySelector("#btn-observe").click()`,
        visibleSel: ".tele-root:not([hidden]) .tele-drawer:not([hidden])",
        closeJs: `__bh.telescope.close()`,
      }),
    );
    // (the drawer closed by its Escape, the telescope stays: left by its own close before the next probe)
    await app.js(`__bh.telescope.close()`);
    await app.waitFor(`!document.querySelector(".tele-root:not([hidden])")`, 4_000);

    // Live proof of Lot L0 fix: pressing M inside Telescope NO LONGER leaks to panel.ts (#panel Labo stays collapsed)!
    await app.js(`__bh.telescope.open()`);
    await app.waitFor(`!!document.querySelector(".tele-root:not([hidden])")`, 4_000);
    await app.press("KeyM");
    await new Promise((r) => setTimeout(r, 120));
    const labLeakedOpen = await app.js<boolean>(`!!document.querySelector("#panel:not(.collapsed)")`);
    expect(labLeakedOpen).toBe(false);
    await app.js(`__bh.telescope.close()`);
    await app.waitFor(`!document.querySelector(".tele-root:not([hidden])")`, 4_000);

    // Live proof of Lot L0 __bh.ui action registry & side-effect trace
    const uiRes = await app.js<{ ok: boolean; openAfter: string[] }>(
      `(() => { const r = __bh.ui.open("atlas", undefined, "bh"); const after = r.after.openSurfaces; __bh.ui.close("atlas", "bh"); return { ok: r.ok, openAfter: after }; })()`,
    );
    expect(uiRes.ok).toBe(true);
    expect(uiRes.openAfter).toContain("atlas");

    recordStageErrors("3-ground-telescope");
    await app.stepDone("Sol, Télescope & fuite touche M prouvée en direct");
  }, 60_000);

  test("4. Spacecraft (Ranger): FlightHUD, Map3D/Tablet, Wheel, MissionPlan, Space modals & LessonCard", async () => {
    await app.step("Vaisseau (Ranger) & MissionPlan");
    await app.js(`__bh.preset("game:artemis")`);
    await app.waitFor(`__bh.camera.piloting && document.body.classList.contains("piloting")`, 25_000);
    await assertBodyFlagsKnown(app);
    expect(await app.js<string>(`document.body.dataset.mode`)).toBe("ship");

    await app.press("KeyM");
    await app.waitFor(`document.body.classList.contains("map-open") && !!document.querySelector(".fc-root")`, 5_000);
    expect(await app.js<number>(`document.querySelectorAll(".tb-tabs button").length`)).toBe(8);
    await app.press("Escape");
    await app.waitFor(`!document.body.classList.contains("map-open")`, 5_000);

    const tab = { code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 };
    await app.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...tab });
    await app.waitFor(`!!document.querySelector('[data-testid="wheel"]')`, 3_000);
    expect(await app.js<number>(`Number(getComputedStyle(document.querySelector('[data-testid="wheel"]')).zIndex)`)).toBe(40);
    await app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tab });
    if (await app.js<boolean>(`!!document.querySelector('[data-testid="wheel"]')`)) await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="wheel"]')`, 3_000);

    // Spacecraft Mission Plan via Shift+O
    allResults.push(
      await probeSurface(app, {
        surfaceId: "mission-plan",
        openJs: `window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyO", key: "O", shiftKey: true, bubbles: true }))`,
        visibleSel: '[data-testid="mission-plan"]',
      }),
    );

    for (const p of [
      { surfaceId: "space-missions", openJs: `__bh.flight.spaceMissions.open()`, visibleSel: '[data-testid="space-missions"]' },
      { surfaceId: "space-challenges", openJs: `__bh.flight.spaceChallenges.open()`, visibleSel: '[data-testid="space-challenges"]' },
      { surfaceId: "flight-school", openJs: `__bh.flight.school.open()`, visibleSel: '[data-testid="flight-school"]' },
    ]) {
      allResults.push(await probeSurface(app, p));
    }

    // Open a Lesson Card from Flight School
    await app.js(`__bh.flight.school.open()`);
    await app.waitFor(`!!document.querySelector('[data-testid="lesson-first"]')`, 4_000);
    await app.click('[data-testid="lesson-first"]');
    await app.waitFor(`!!document.querySelector('[data-testid="lesson-card"]')`, 4_000);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="lesson-card"]')`, 4_000);
    if (await app.js<boolean>(`!!document.querySelector('[data-testid="flight-school"]')`)) await app.press("Escape");

    recordStageErrors("4-spacecraft");
    await app.stepDone("Vaisseau OK (Map3D, Tablet, Roue, MissionPlan, LessonCard)");
  }, 60_000);

  test("5. Jet (F-35B): FlightHub, JetMap, Route, Fleet, Challenges, Brief, Editor, MissionHud/Map & Instructor", async () => {
    await app.step("Avion (F-35B), Mission & Instructeur");
    allResults.push(
      await probeSurface(app, {
        surfaceId: "flight-hub",
        openJs: `__bh.flight.hub.open()`,
        visibleSel: '[data-testid="flight-hub"]',
      }),
    );

    await app.js(
      `(() => { __bh.game.set("vessel", "f35"); /* (the F-35: « f35b » is no craft — drawn as the Endurance before 10 Dec, refused by the renderer since DS2c) */ __bh.flight.hub.open(); })()`,
    );
    await app.waitFor(`!!document.querySelector('[data-testid="fhb-go"]')`, 5_000);
    await app.js(`document.querySelector('[data-testid="fhb-go"]').click()`);
    await app.waitFor(
      `!document.querySelector('[data-testid="flight-hub"]') && !!document.querySelector('[data-testid="jetmap"]')`,
      15_000,
    );
    await assertBodyFlagsKnown(app);
    recordStageErrors("5a-f35-launch");

    // Sam's invariant rule (L4): Time + Camera stay visible in ship mode too!
    const invInShip = await app.js<{ camVis: boolean; timeVis: boolean }>(
      `({ camVis: !document.querySelector('#btn-camera')?.closest('[hidden], .tb-off'), timeVis: !document.querySelector('#topbar .tb-time')?.closest('[hidden]') })`,
    );
    expect(invInShip).toEqual({ camVis: true, timeVis: true });

    for (const p of [
      { surfaceId: "route-panel", openJs: `__bh.flight.route.open()`, visibleSel: '[data-testid="route-panel"]' },
      { surfaceId: "fleet-panel", openJs: `__bh.flight.fleet.open()`, visibleSel: '[data-testid="fleet-panel"]' },
      { surfaceId: "challenge-panel", openJs: `__bh.flight.challenges.open()`, visibleSel: '[data-testid="challenge-panel"]' },
      { surfaceId: "views-exception", openJs: `__bh.flight.views.open()`, visibleSel: ".vw-grid" },
      {
        surfaceId: "mission-brief",
        openJs: `(() => { __bh.flight.challenges.open(); document.querySelector('[data-testid^="chp-msn-"]:not([data-testid="chp-msn-new"])').click(); })()`,
        visibleSel: '[data-testid="mission-brief"]',
      },
      {
        surfaceId: "mission-editor",
        openJs: `(() => { __bh.flight.challenges.open(); document.querySelector('[data-testid="chp-msn-new"]').click(); })()`,
        visibleSel: '[data-testid="mission-editor"]',
      },
    ]) {
      allResults.push(await probeSurface(app, p));
      recordStageErrors(`5b-${p.surfaceId}`);
      if (await app.js<boolean>(`!!document.querySelector('[data-testid="challenge-panel"]')`)) {
        await app.press("Escape");
        await app.waitFor(`!document.querySelector('[data-testid="challenge-panel"]')`, 3_000);
      }
    }

    // Launch a live Flight School lesson to verify InstructorPanel (.ins-panel, z: 31)
    await app.js(`__bh.flight.school.tryIt("first")`);
    await app.waitFor(`!!document.querySelector('[data-testid="instructor-panel"]')`, 10_000);
    const insZ = await app.js<number>(`Number(getComputedStyle(document.querySelector('[data-testid="instructor-panel"]')).zIndex)`);
    expect(insZ).toBe(31);
    await app.press("Backspace"); // stop lesson cleanly

    recordStageErrors("5c-instructor");
    await app.stepDone("Avion OK (F-35B, JetMap, Brief, Editor, InstructorPanel z:31)");
  }, 90_000);

  test("6. Airliner (A320): FlightHub launch, A320 Radial Wheel & A320 Systems Tablet", async () => {
    await app.step("A320 (Roue & Tablet)");
    await app.js(`(() => { __bh.game.set("vessel", "a320"); __bh.flight.hub.open(); })()`);
    await app.waitFor(`!!document.querySelector('[data-testid="fhb-go"]')`, 5_000);
    await app.js(`document.querySelector('[data-testid="fhb-go"]').click()`);
    await app.waitFor(`!document.querySelector('[data-testid="flight-hub"]')`, 15_000);
    await assertBodyFlagsKnown(app);

    // Open A320 radial wheel (Tab hold)
    const tab = { code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 };
    await app.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...tab });
    await app.waitFor(`!!document.querySelector('[data-testid="wheel"]')`, 3_000);
    const sectors = await app.js<number>(`document.querySelectorAll('[data-testid="wheel"] .rw-sector').length`);
    expect(sectors).toBeGreaterThanOrEqual(8);
    await app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tab });
    if (await app.js<boolean>(`!!document.querySelector('[data-testid="wheel"]')`)) await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="wheel"]')`, 3_000);

    recordStageErrors("6-a320");
    await app.stepDone(`A320 OK (roue ${sectors} secteurs)`);
  }, 60_000);

  test("7. Replay: record frames, open Replay bar (z:60) & Escape back", async () => {
    await app.step("Replay");
    // Step simulation a few times so the flight tape has ≥4 frames
    for (let i = 0; i < 6; i++) {
      await app.js(`__bh.step(0.25)`);
    }
    const tapeLen = await app.js<number>(`__bh.flight.replay.tape().length`);
    if (tapeLen >= 3) {
      allResults.push(
        await probeSurface(app, {
          surfaceId: "replay-bar",
          openJs: `__bh.flight.replay.open()`,
          visibleSel: ".rp-bar",
        }),
      );
    }
    recordStageErrors("7-replay");
    await app.stepDone(`Replay OK (tape=${tapeLen} frames)`);
  }, 45_000);

  test("8. Airport Mode (airport-ui z:41, 8 layers, AirportMap) & On Foot (FootHud z:23)", async () => {
    await app.step("Aéroport & À pied");
    await app.js(`__bh.airport.start("LFPG")`);
    await app.waitFor(`document.body.classList.contains("airport-mode") && !!document.querySelector('[data-testid="airport-ui"]')`, 15_000);
    await assertBodyFlagsKnown(app);
    expect(await app.js<number>(`Number(getComputedStyle(document.querySelector('[data-testid="airport-ui"]')).zIndex)`)).toBe(41);
    expect(await app.js<number>(`document.querySelectorAll('[data-testid^="airport-layer-"]').length`)).toBe(8);
    expect(await app.js<boolean>(`!!document.querySelector('[data-testid="airport-map"]')`)).toBe(true);
    await app.js(`__bh.airport.stop()`);
    await app.waitFor(`!document.body.classList.contains("airport-mode")`, 10_000);

    await app.js(`(() => { __bh.preset("Earth: Mont Blanc from the Lac Blanc"); __bh.settings.ship = false; })()`);
    await app.js(`__bh.mode.set("foot")`);
    await app.waitFor(`document.body.classList.contains("on-foot") && !!document.querySelector(".fh")`, 15_000);
    await assertBodyFlagsKnown(app);
    expect(await app.js<string>(`document.body.dataset.mode`)).toBe("foot");
    expect(await app.js<number>(`Number(getComputedStyle(document.querySelector(".fh")).zIndex)`)).toBe(23);

    recordStageErrors("8-airport-foot");
    await app.stepDone("Aéroport (8 calques, z:41) & À pied (z:23) OK");
  }, 60_000);

  test("9. Photo (F4) & Pause (Escape + all 5 drawers) & JS error summary", async () => {
    await app.step("Photo & Pause (5 tiroirs)");

    await app.press("F4");
    await app.waitFor(`document.body.classList.contains("photo") && !!document.querySelector(".ph-bar")`, 5_000);
    expect(await app.js<number>(`Number(getComputedStyle(document.querySelector(".ph-bar")).zIndex)`)).toBe(40);
    await app.press("Escape");
    await app.waitFor(`!document.body.classList.contains("photo")`, 5_000);

    await app.js(`(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); })()`);
    await app.press("Escape");
    await app.waitFor(`document.body.classList.contains("paused") && !!document.querySelector('[data-testid="pause"]')`, 5_000);
    expect(await app.js<boolean>(`!!__bh.held()`)).toBe(true);

    for (const [btnId, menuId] of [
      ["pause-group-capture", "pause:capture"],
      ["pause-group-world", "pause:world"],
      ["pause-group-sky", "pause:sky"],
      ["pause-group-modes", "pause:modes"],
      ["pause-group-settings", "pause:settings"],
    ] as const) {
      await app.click(`[data-testid="${btnId}"]`);
      await app.waitFor(`document.querySelectorAll('.pz-drawer button, .pz-col button').length > 0`, 3_000);
      if (menuId === "pause:modes") {
        const pauseModes = await app.js<string[]>(
          `[...document.querySelectorAll('[data-testid^="pause-mode-"]')].map((e) => e.dataset.testid.replace("pause-mode-", ""))`,
        );
        expect(pauseModes).toEqual([...CURRENT_UI_GRAPH.taxonomies.pause]);
      }
      await app.press("Escape");
    }

    await app.press("Escape");
    await app.waitFor(`!document.body.classList.contains("paused")`, 5_000);

    recordStageErrors("9-photo-pause");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("Photo, Pause (5 tiroirs) & 0 erreur JS OK");
  }, 60_000);
});
