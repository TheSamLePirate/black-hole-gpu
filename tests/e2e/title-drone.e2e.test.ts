import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — By drone on the title (PLAN-DRONE-SIM-AAA DS14 — Sam, 11 Dec 2026: « Dans le Menu title, il faudra rajouter le mode
// Drone, avec une image du drone à Paris (tour Eiffel). Accès facile au mode drone, comme l'avion »). The real page, real clicks:
//   - the title: the By drone card beside By plane, its picture the drone at Paris;
//   - its screen: a tab per drone (E / Q), each its sheet read from its airframe; a photo drone's races and lessons shown locked
//     (a click launches nothing, the preview says why);
//   - Paris launched by a click: the 5″ set down on the Champ-de-Mars facing the Eiffel Tower, disarmed, the FPV camera on it;
//   - from the game, the pause's Change mode › By drone: its screen again, the Champ-de-Mars race launched — the drone behind its
//     start gate, the race waiting for it;
//   - (13 Dec 2026, Sam: « le F-35 reste l'appareil utilisé ; le menu top garde les avions et vaisseaux ») the top bar is the
//     drone's: the craft flown the drone (`fleet.active`, `settings.vessel`), its name the drone's model, none of the F-35's chips
//     (AP, A/THR, gear, NAV) nor a spacecraft's; its craft menu, opened by a real click, the six drone models — the photo 250 g
//     clicked: the drone set down again as it, the bar's name its; ] the next model (the 720 g), [ back.
// Steps: 1 the title · 2 its screen · 3 Paris · 4 the race from the pause · 5 the bar's craft menu. Shots in remote-results/title-drone/.
// Duration: ~3 min on this Mac (Paris from the e2e cache). Done when: the five steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/title-drone";
const PARIS = { lat: 48.85601, lon: 2.29812, hdg: 314 };

interface DroneSt {
  flown: boolean;
  armed: boolean;
  onGround: boolean;
  lat: number;
  lon: number;
  headingDeg: number;
  airframe: { id: string };
  race: { course: string; status: string } | null;
}

test.skipIf(!E2E)(
  "By drone on the title: its card and picture, its drones' tabs and sheets, a photo drone's races locked, Paris launched by a click, the race from the pause",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, tiles: true });
    app.steps(["1 · l'écran titre", "2 · l'écran En drone", "3 · Paris", "4 · la course depuis la pause", "5 · la barre : ses drones"]);
    /** the top bar's craft group: its name, and which of the aircraft's and spacecraft's chips are shown */
    const bar = () =>
      app.js<{ name: string; vessel: string; active: string; air: string[]; space: string[] }>(
        `(() => { const shown = (k) => { const e = document.querySelector("[data-testid=tb-chip-" + k + "]"); return !!e && !e.hidden && e.offsetParent !== null; };
        return { name: document.querySelector("[data-testid=tb-craft-btn] .fl-viewname")?.textContent ?? "", vessel: __bh.settings.vessel,
          active: __bh.fleet.active, air: ["ap", "athr", "gear", "nav"].filter(shown), space: ["hudk", "sas", "hold", "auto"].filter(shown) }; })()`,
      );
    const st = () => app.js<DroneSt | null>("(__bh.touch(), __bh.drone.state())");
    const screen = () =>
      app.js<{ drone: string; sheet: string; mark: string } | null>(
        `(() => { const p = document.querySelector(".tt-root [data-mode=drone]"); if (!p) return null;
        return { drone: p.dataset.drone, sheet: document.querySelector("[data-testid=title-drone-sheet]")?.textContent ?? "",
          mark: document.querySelector(".tt-preview-mark")?.textContent ?? "" }; })()`,
      );
    const shot = async (name: string) => {
      const r = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 86 });
      await Bun.write(`${OUT}/${name}.jpg`, Buffer.from(r.data, "base64"));
      console.log(`  [shot] ${OUT}/${name}.jpg`);
    };
    /** the ground's distance on the ellipsoid's local plane [m] (a few hundred metres: flat is fine) */
    const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
      Math.hypot((a.lat - b.lat) * 111_200, (a.lon - b.lon) * 111_200 * Math.cos((a.lat * Math.PI) / 180));
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · l'écran titre");
      await app.waitFor(`!!document.querySelector("[data-testid=title-mode-drone]")`, 60_000);
      const cards = await app.js<string[]>(
        `[...document.querySelectorAll('[data-testid^="title-mode-"]')].map((e) => e.dataset.testid.replace("title-mode-", ""))`,
      );
      check(cards.indexOf("drone") === cards.indexOf("plane") + 1, `By drone beside By plane (${cards.join(" · ")})`);
      const art = await app.js<{ src: string; w: number }>(
        `(() => { const i = document.querySelector("[data-testid=title-mode-drone] img"); return { src: i.currentSrc || i.src, w: i.naturalWidth }; })()`,
      );
      check(/mode-drone-card/.test(art.src) && art.w > 0, `its picture loaded (${art.src.split("/").pop()}, ${art.w} px)`);
      await Bun.sleep(600);
      await shot("1-titre");
      await app.stepDone(`cartes : ${cards.join(" · ")}`, problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · l'écran En drone");
      await app.click("[data-testid=title-mode-drone]");
      await app.waitFor(`!!document.querySelector(".tt-root [data-mode=drone]")`, 5000);
      await Bun.sleep(500);
      const s0 = await screen();
      check(s0?.drone === "fpv5-freestyle", `the 5″ first (${s0?.drone})`);
      check(/ALT HOLD\s*oui|ALT HOLD\s*yes/.test(s0?.sheet ?? ""), `its sheet: ALT HOLD on board (${s0?.sheet.slice(-60)})`);
      check((await app.js<string>("document.activeElement?.dataset.testid ?? ''")) === "title-drone-drone-paris", "Paris focused first");
      const tabs = await app.js<number>(`document.querySelectorAll("[data-testid^=title-drone-]").length`);
      check(tabs >= 6 + 3 + 2 + 5, `its tabs and entries (${tabs})`);
      await shot("2-ecran-drone");
      await app.press("KeyE", "e");
      await Bun.sleep(400);
      const s1 = await screen();
      check(s1?.drone === "whoop-65" && /ALT HOLD\s*(non|no)\b/.test(s1.sheet), `E: the whoop, no barometer (${s1?.drone})`);
      await app.click("[data-testid=title-drone-photo-250]");
      await app.waitFor(`document.querySelector(".tt-root [data-mode=drone]")?.dataset.drone === "photo-250"`, 3000);
      await Bun.sleep(400);
      const race = "[data-testid=title-drone-race-champ-de-mars]";
      check(await app.js<boolean>(`document.querySelector("${race}").classList.contains("locked")`), "the photo drone: the race locked");
      await app.js(`(document.querySelector("${race}").scrollIntoView({ block: "center" }), true)`);
      await Bun.sleep(300);
      await app.click(race);
      await Bun.sleep(600);
      check(await app.js<boolean>(`!!document.querySelector(".tt-root [data-mode=drone]")`), "a click on it launches nothing");
      const why = (await screen())?.mark ?? "";
      check(/FPV/.test(why), `the preview says why (${why})`);
      await shot("2b-photo-course-fermee");
      await app.click("[data-testid=title-drone-fpv5-freestyle]");
      await app.waitFor(`document.querySelector(".tt-root [data-mode=drone]")?.dataset.drone === "fpv5-freestyle"`, 3000);
      await app.stepDone("6 drones, fiches, verrous", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · Paris");
      await app.js(`(document.querySelector("[data-testid=title-drone-drone-paris]").scrollIntoView({ block: "center" }), true)`);
      await Bun.sleep(300);
      await app.click("[data-testid=title-drone-drone-paris]");
      await app.waitProgress(`(__bh.touch(), __bh.drone.state()?.flown === true)`, "the drone taken at Paris", { maxMs: 120_000 });
      await Bun.sleep(1500);
      const d = (await st())!;
      const off = dist(d, PARIS);
      const turn = Math.abs(((((d.headingDeg - PARIS.hdg) % 360) + 540) % 360) - 180);
      check(d.airframe.id === "fpv5-freestyle", `the 5″ flown (${d.airframe.id})`);
      check(off < 15, `set down on the Champ-de-Mars (${off.toFixed(1)} m from the place)`);
      check(turn < 10, `facing the Eiffel Tower (${d.headingDeg.toFixed(0)}° for ${PARIS.hdg}°)`);
      check(d.onGround && !d.armed, "on the ground, disarmed");
      // (the top bar the drone's — 13 Dec 2026: it kept the F-35's name and chips, its HUD hidden for the OSD not drawn)
      await Bun.sleep(500);
      const b3 = await bar();
      check(b3.active === "drone" && b3.vessel === "drone", `the craft flown: the drone (fleet ${b3.active}, setting ${b3.vessel})`);
      check(/5″/.test(b3.name), `the bar's craft: the drone's model (« ${b3.name} »)`);
      check(
        b3.air.length === 0 && b3.space.length === 0,
        `no aircraft's nor spacecraft's chip on the bar (${[...b3.air, ...b3.space].join(", ") || "none"})`,
      );
      await app.dataSettled("the Champ-de-Mars", { maxMs: 90_000 });
      await app.js(`(Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0 }), __bh.touch(), true)`);
      await app.settled();
      // (the GIS's Eiffel Tower with the drone flown — sim.ts, DS14: before, the GIS's 3D objects drew in the free camera only —; Sam,
      // 11 Dec 2026: « Oui, pour Paris »: the launch at Paris turned « GIS data » on in flight. Then « GIS data » off: none drawn —
      // the negative witness —; on again: the tower drawn and the BD TOPO's blocks masked under it)
      const drawn = () => app.js<number>("(__bh.touch(), __bh.gis.state().models?.drawn ?? 0)");
      check(await app.js<boolean>("__bh.gis.flight().on"), "Paris launched: « GIS data » turned on in flight");
      const tower0 = await app.waitOptional("(__bh.touch(), (__bh.gis.state().models?.drawn ?? 0) >= 1)", 40_000);
      check(tower0 !== null, `the GIS's Eiffel Tower drawn with the drone (${await drawn()} object(s))`);
      await app.js("(__bh.gis.flight(false), true)");
      await Bun.sleep(1500);
      check((await drawn()) === 0, `« GIS data » off in flight: no GIS object drawn (${await drawn()})`);
      await shot("3-paris-fpv");
      await app.js("(__bh.gis.flight(true), true)");
      const tower = await app.waitOptional("(__bh.touch(), (__bh.gis.state().models?.drawn ?? 0) >= 1)", 40_000);
      check(tower !== null, `« GIS data » on again: the tower drawn (${await drawn()} object(s))`);
      await app.settled();
      await Bun.sleep(1500);
      await shot("3b-paris-fpv-tour");
      // (its cost in flight — Sam: « le coût mesuré en vol ensuite sur les deux Mac » —: the frame's GPU time, profiler off, the
      // median of 60 frames with the tower and without, 4 alternations, the FPV view held still; the difference net of the BD TOPO's
      // blocks it replaces)
      await app.js("(__bh.renderer.prof.enabled = false, true)");
      const measure = async () => {
        const f0 = await app.js<number>("__bh.renderer.completedFrames");
        await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${f0 + 80})`, 60_000);
        const fr = await app.js<number[]>("__bh.renderer.frameTelemetry.durationsMs.slice(-60)");
        return [...fr].sort((x, y) => x - y)[30]!;
      };
      const runs: { with: number[]; without: number[] } = { with: [], without: [] };
      for (let k = 0; k < 4; k++) {
        await app.js("(__bh.gis.flight(true), true)");
        await app.waitOptional("(__bh.touch(), (__bh.gis.state().models?.drawn ?? 0) >= 1)", 20_000);
        await Bun.sleep(1500);
        runs.with.push(await measure());
        await app.js("(__bh.gis.flight(false), true)");
        await app.waitOptional("(__bh.touch(), (__bh.gis.state().models?.drawn ?? 0) === 0)", 20_000);
        await Bun.sleep(1500);
        runs.without.push(await measure());
      }
      const med = (v: number[]) => [...v].sort((x, y) => x - y)[v.length >> 1]!;
      const dTower = med(runs.with.map((x, i) => x - runs.without[i]!));
      console.log(
        `  COST the GIS tower in flight (frame GPU, profiler off, median of 60 frames, 4 alternations): with ${med(runs.with).toFixed(2)} ms, ` +
          `without ${med(runs.without).toFixed(2)} ms → ${dTower.toFixed(2)} ms (${JSON.stringify(runs)})`,
      );
      await Bun.write(`${OUT}/tower-cost.json`, JSON.stringify({ runs, dTower }, null, 1));
      check(Number.isFinite(dTower), `the tower's cost in flight measured: ${dTower.toFixed(2)} ms`);
      await app.js("(__bh.gis.flight(false), true)");
      await app.stepDone(
        `à ${off.toFixed(1)} m, cap ${d.headingDeg.toFixed(0)}°, tour du SIG ${tower !== null ? "vue" : "absente"}, son coût ${dTower.toFixed(2)} ms`,
        problems.length === 0,
      );

      // ---------------------------------------------------------------- 4
      await app.step("4 · la course depuis la pause");
      const veiled = await app.waitOptional(`!document.querySelector("[data-testid=entry]")`, 30_000);
      if (veiled === null) console.log("  the entry's veil still up after 30 s — went on");
      await app.press("Escape");
      await app.waitFor(`!!document.querySelector("[data-testid=pause]")`, 5000);
      await Bun.sleep(400);
      await app.click("[data-testid=pause-group-modes]");
      await app.waitFor(`!!document.querySelector("[data-testid=pause-mode-drone]")`, 3000);
      await Bun.sleep(300);
      await app.click("[data-testid=pause-mode-drone]");
      await app.waitFor(`!!document.querySelector(".tt-root [data-mode=drone]")`, 5000);
      await Bun.sleep(400);
      check(true, "Change mode › By drone: its screen");
      await app.js(`(document.querySelector("${race}").scrollIntoView({ block: "center" }), true)`);
      await Bun.sleep(300);
      await app.click(race);
      await app.waitProgress(`(__bh.touch(), __bh.drone.state()?.race?.course === "champ-de-mars")`, "the race begun", { maxMs: 60_000 });
      const r = (await st())!;
      check(r.race?.status === "wait", `the race waits for the drone (${r.race?.status})`);
      check(
        dist(r, { lat: 48.8559, lon: 2.2981 }) < 40,
        `behind its start gate (${dist(r, { lat: 48.8559, lon: 2.2981 }).toFixed(0)} m from the course's origin)`,
      );
      await Bun.sleep(2000);
      await shot("4-course");
      await app.stepDone(r.race?.status ?? "?", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · la barre : ses drones");
      await app.js("(__bh.drone.race(null), true)");
      await app.click("[data-testid=tb-craft-btn]");
      await app.waitFor(`!!document.querySelector(".fl-craftmenu:not([hidden]) [data-testid^=tb-drone-]")`, 3000);
      const items = await app.js<string[]>(
        `[...document.querySelectorAll(".fl-craftmenu:not([hidden]) .fl-menu-i")].map((b) => b.dataset.testid ?? b.textContent)`,
      );
      check(
        items.length === 6 && items.every((x) => x.startsWith("tb-drone-")),
        `its craft menu: the six drone models, no aircraft nor spacecraft (${items.join(", ")})`,
      );
      await shot("5-menu-drones");
      await app.click("[data-testid=tb-drone-photo-250]");
      const p250 = await app.waitOptional(`(__bh.touch(), __bh.drone.state()?.airframe.id === "photo-250")`, 10_000);
      const b5 = await bar();
      check(p250 !== null, `the photo 250 g clicked: flown (${(await st())?.airframe.id})`);
      check(/250/.test(b5.name) && b5.air.length === 0 && b5.space.length === 0, `the bar: « ${b5.name} », no other craft's chip`);
      await app.press("BracketRight", "]");
      const p720 = await app.waitOptional(`(__bh.touch(), __bh.drone.state()?.airframe.id === "photo-720")`, 10_000);
      check(p720 !== null, `] : the next model, the photo 720 g (${(await st())?.airframe.id}, bar « ${(await bar()).name} »)`);
      await app.press("BracketLeft", "[");
      const back = await app.waitOptional(`(__bh.touch(), __bh.drone.state()?.airframe.id === "photo-250")`, 10_000);
      check(back !== null, `[ : back to the photo 250 g (${(await st())?.airframe.id})`);
      check((await bar()).active === "drone", "still the drone flown");
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.join(" | ")})`);
      await app.stepDone(`barre : « ${(await bar()).name} »`, problems.length === 0);
    } finally {
      app.close();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);
