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
//     start gate, the race waiting for it.
// Steps: 1 the title · 2 its screen · 3 Paris · 4 the race from the pause. Shots in remote-results/title-drone/.
// Duration: ~3 min on this Mac (Paris from the e2e cache). Done when: the four steps' checks said and none failed.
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
    app.steps(["1 · l'écran titre", "2 · l'écran En drone", "3 · Paris", "4 · la course depuis la pause"]);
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
      await app.dataSettled("the Champ-de-Mars", { maxMs: 90_000 });
      await app.js(`(Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0 }), __bh.touch(), true)`);
      await app.settled();
      // (the GIS's Eiffel Tower with the drone flown — sim.ts, DS14: before, the GIS's 3D objects drew in the free camera only):
      // « GIS data » off in flight, none drawn — the negative witness —; on, the tower drawn and the BD TOPO's blocks masked under it
      const drawn = () => app.js<number>("(__bh.touch(), __bh.gis.state().models?.drawn ?? 0)");
      await app.js("(__bh.gis.flight(false), true)");
      await Bun.sleep(1500);
      check((await drawn()) === 0, `« GIS data » off in flight: no GIS object drawn (${await drawn()})`);
      await shot("3-paris-fpv");
      await app.js("(__bh.gis.flight(true), true)");
      const tower = await app.waitOptional("(__bh.touch(), (__bh.gis.state().models?.drawn ?? 0) >= 1)", 40_000);
      check(tower !== null, `« GIS data » on in flight: the GIS's Eiffel Tower drawn with the drone (${await drawn()} object(s))`);
      await app.settled();
      await Bun.sleep(1500);
      await shot("3b-paris-fpv-tour");
      await app.js("(__bh.gis.flight(false), true)");
      await app.stepDone(
        `à ${off.toFixed(1)} m, cap ${d.headingDeg.toFixed(0)}°, tour du SIG ${tower !== null ? "vue" : "absente"}`,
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
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.join(" | ")})`);
      await app.stepDone(r.race?.status ?? "?", problems.length === 0);
    } finally {
      app.close();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);
