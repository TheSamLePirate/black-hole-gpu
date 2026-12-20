import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The world's lighthouses, night and day (PLAN-PHARES-AAA PH3–PH5, 19 Dec 2026): a visual check in raster of a lit lighthouse
// (Créac'h, Ouessant; else Cordouan, Eckmühl) found by name, the free camera put by `__bh.lighthouses.look` (`ship: false` first).
// PH3 « lighthouse lamps »: at night (Sun well below the horizon), fair weather, a close shot, a far shot 15 km out at 50 m, then
// frames over ~10 s to see the characters flash (ph3-*.png).
// PH5 « lighthouse beams »: at night, 3 km out on the sea side, 30 m up, 6 frames 0.4 s apart (the beams turning), an A/B with the
// setting `lighthouseBeams` off (ph5-beams-off.png) then on again, and one shot in a custom weather of 4 km visibility (ph5-fog.png).
// PH4 procedural towers: by day (12:00Z), the default `look` and one from 150 m, 40 m up (ph4-tower-day*.png).
// PH6 heritage towers: by day, each of the ten (`__bh.lighthouses.heritage()`, found by name, its card's `heritage` checked) from
// its default `look` (ph6-<qid>.png); `PH6_SITES` a comma list of Wikidata items to shoot only those.
// PH7 the scanner and the card: at night 4 km out, the scanner held in identification (ph7-scanner.png: the label « PHARE · name ·
// character range »; the overlay's labels not readable from `__bh`, the conditions they are drawn under asserted); the card by
// `__bh.lighthouses.card(id)` (ph7-card.png: `[data-testid=gis-lighthouse]` with « Fl(2) » and « 32 M »), closed by `card(null)`; by
// day, the GIS panel open, a real CDP click on the tower's pixels (found by `renderer.surfaceAt`, instance `lh:<id>#n`) opening it
// (ph7-click.png).
// At each shot `__bh.lighthouses.state()` (lamps, lit, towers, beamsDrawn, sunAlt, visibility) logged. `PH_PARTS` picks the parts
// (comma list of ph3, ph5, ph4, ph6, ph7; default all). Shots in docs/progress/phares/.
// Duration: ~3–4 min without ph6 (this Mac, headless; the Ouessant relief up to 150 s on a first load); ph6 ~30–90 s a site; ph7
// alone ~80 s (19 Dec, tiles on the disk).
// Done when: the shots taken, lamps > 0 and lit ≤ lamps, beamsDrawn > 0 at night with the beams on and 0 with them off, by day
// (Sun over +0.5°) lamps === 0 and beamsDrawn === 0 with towers > 0, each heritage site's card a heritage one and state().heritage
// ≥ 1 there; (PH7) the scan held in ident with the lighthouse within its reach, the card's id and text (« Fl(2) », « 32 M », ⌖), closed
// by card(null), opened by a click on the tower; no console error.
afterAll(stopServer);

const OUT = "docs/progress/phares";
const NIGHT = process.env.PH_DATE ?? "2026-12-19T22:30:00Z";
const DAY = process.env.PH_DAY ?? "2026-12-19T12:00:00Z";
const PARTS = new Set((process.env.PH_PARTS ?? "ph3,ph5,glints,ph4,ph6,ph7").split(","));
const PH6_SITES = process.env.PH6_SITES ? new Set(process.env.PH6_SITES.split(",")) : null;

test.skipIf(!E2E)(
  "lighthouses: lamps and beams at night, tower by day",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    try {
      app.steps([
        "1 · le phare",
        "2 · feux (PH3)",
        "3 · faisceaux (PH5)",
        "3b · reflets sur la mer",
        "4 · tour de jour (PH4)",
        "5 · patrimoine (PH6)",
        "6 · scanner et fiche (PH7)",
        "7 · erreurs",
      ]);
      await app.waitFor("!!__bh.lighthouses && !!__bh.game", 60_000);

      await app.step("1 · le phare");
      let hit: { id: string; name: string; lat: number; lon: number } | null = null;
      for (const q of ["Créac'h", "Cordouan", "Eckmühl"]) {
        const r = await app.js<{ id: string; name: string; lat: number; lon: number }[]>(`__bh.lighthouses.find(${JSON.stringify(q)}, 3)`);
        console.log(`  find(${q}) →`, JSON.stringify(r));
        if (r?.length) {
          hit = r[0]!;
          break;
        }
      }
      expect(hit).not.toBeNull();
      const id = JSON.stringify(hit!.id);
      const setDate = (iso: string) => app.js(`(() => { __bh.game.setDate(${JSON.stringify(iso)}); __bh.touch(); return true; })()`);
      await app.js(
        `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0, weather: "fair", wind: 0, earthClouds: 0 }); __bh.game.set("lighthouseBeams", true); return true; })()`,
      );
      await setDate(NIGHT);
      await app.stepDone(hit!.name);

      type St = { lamps: number; lit: number; towers: number; beamsDrawn: number; sunAlt: number; visibility: number };
      const log = async (tag: string, near = true) => {
        const s = await app.js<St>(
          `(() => { const s = __bh.lighthouses.state(); return { ...s, sun: __bh.sunElevation?.() ?? null }; })()`,
        );
        console.log(`  [${tag}] state ${JSON.stringify(s)}`);
        if (near) {
          const n = await app.js<unknown[]>(
            `__bh.lighthouses.near(3).map((x) => ({ name: x.name, d: Math.round(x.d), lit: x.lit, h: x.height, shape: x.shape, colours: x.colours, ch: x.lights?.map((l) => l.character + " " + l.range).join(" | ") }))`,
          );
          console.log(`  [${tag}] near ${JSON.stringify(n)}`);
        }
        return s;
      };
      const look = async (opts: string, label: string, maxMs = 60_000) => {
        const why = await app.js<string | null>(`__bh.lighthouses.look(${id}${opts ? `, ${opts}` : ""})`);
        console.log(`  look ${opts || "(default)"} →`, why);
        expect(why).toBeNull();
        await app.dataSettled(label, { maxMs });
        await Bun.sleep(1500);
      };
      const checks: [string, boolean][] = [];

      await app.step("2 · feux (PH3)");
      if (PARTS.has("ph3")) {
        await look("", "the lighthouse's ground", 150_000);
        await app.shot(`${OUT}/ph3-close.png`);
        const s1 = await log("close");
        await look("{ dist: 15000, up: 50 }", "the coast", 150_000);
        await app.shot(`${OUT}/ph3-far.png`);
        const s2 = await log("far");
        const lits: number[] = [];
        for (let i = 0; i < 8; i++) {
          await Bun.sleep(1200);
          await app.snap(`${OUT}/ph3-flash-${i}.png`);
          lits.push(await app.js<number>("__bh.lighthouses.state().lit"));
        }
        console.log("  lit over ~10 s:", lits.join(" "));
        checks.push(["ph3 lamps > 0", s1.lamps > 0], ["ph3 lit ≤ lamps", s1.lit <= s1.lamps && s2.lit <= s2.lamps]);
        await app.stepDone(`${s1.lit}/${s1.lamps} · ${lits.join(" ")}`);
      } else await app.stepDone("skipped");

      await app.step("3 · faisceaux (PH5)");
      if (PARTS.has("ph5")) {
        await look("{ dist: 3000, up: 30 }", "the lighthouse from 3 km", 150_000);
        const drawn: number[] = [];
        for (let i = 0; i < 6; i++) {
          await app.snap(`${OUT}/ph5-beams-${i}.png`);
          drawn.push((await log(`beams ${i}`, i === 0)).beamsDrawn);
          await Bun.sleep(400);
        }
        console.log("  beamsDrawn:", drawn.join(" "));
        checks.push(["ph5 beamsDrawn > 0 at night", drawn.some((d) => d > 0)]);
        // A/B: the setting off — the beams must vanish — then on again
        await app.js(`(() => { __bh.game.set("lighthouseBeams", false); __bh.touch(); return true; })()`);
        await Bun.sleep(1500);
        await app.snap(`${OUT}/ph5-beams-off.png`);
        const off = await log("beams off", false);
        checks.push(["ph5 beamsDrawn 0 with the setting off", off.beamsDrawn === 0]);
        await app.js(`(() => { __bh.game.set("lighthouseBeams", true); __bh.touch(); return true; })()`);
        await Bun.sleep(1500);
        await app.snap(`${OUT}/ph5-beams-on-again.png`);
        const on = await log("beams on again", false);
        checks.push(["ph5 beams back on", on.beamsDrawn > 0]);
        // fog-ish: a custom weather of 4 km visibility
        await app.js(
          `(() => { __bh.game.set("weather", "custom"); __bh.game.set("wxVisibility", 4000); __bh.game.set("wxFogTop", 0); __bh.touch(); return true; })()`,
        );
        await Bun.sleep(3000);
        await app.snap(`${OUT}/ph5-fog.png`);
        await log("fog 4 km", false);
        await app.js(`(() => { __bh.game.set("weather", "fair"); __bh.touch(); return true; })()`);
        await app.stepDone(drawn.join(" ") + ` · off ${off.beamsDrawn} · on ${on.beamsDrawn}`);
      } else await app.stepDone("skipped");

      await app.step("3b · reflets sur la mer");
      if (PARTS.has("glints")) {
        // (Sam, 19 Dec 2026: the lights on the sea) from the sea 4 km out, 12 m up: the glitter paths under the lamps; the pass's lever
        // off then on (its A/B); a calm (2 m/s) then a strong wind (15 m/s) — the custom weather's —: the path narrow, then broad
        await app.js(
          `(() => { __bh.game.set("weather", "custom"); __bh.game.set("wxSpeed", 2); __bh.game.set("wxVisibility", 30000); __bh.game.set("wxFogTop", 0); __bh.game.set("wxRain", 0); __bh.touch(); return true; })()`,
        );
        await look("{ dist: 4000, up: 12 }", "the lighthouse from the sea, 12 m up", 150_000);
        await Bun.sleep(2500);
        const calm = await app.js<St & { glints: number; wind: number }>("__bh.lighthouses.state()");
        console.log(`  [glints calm] ${JSON.stringify({ glints: calm.glints, wind: calm.wind, lamps: calm.lamps, lit: calm.lit })}`);
        for (let i = 0; i < 3; i++) {
          await app.snap(`${OUT}/glints-calm-${i}.png`);
          await Bun.sleep(700);
        }
        // (Sam, 20 Dec 2026: the waves' facets — the same instant, the scene's time paused, the waves read then the statistical path
        // alone; four instants, a flash caught in one of them)
        for (let i = 0; i < 4; i++) {
          await app.js(`(() => { __bh.game.pause(false); return true; })()`);
          await Bun.sleep(900 + 700 * i);
          await app.js(`(() => { __bh.game.pause(true); __bh.renderer.lighthouseGlintWaves = true; __bh.touch(); return true; })()`);
          await Bun.sleep(1200);
          await app.snap(`${OUT}/glints-waves-${i}.png`);
          await app.js(`(() => { __bh.renderer.lighthouseGlintWaves = false; __bh.touch(); return true; })()`);
          await Bun.sleep(1200);
          await app.snap(`${OUT}/glints-stat-${i}.png`);
          await app.js(`(() => { __bh.renderer.lighthouseGlintWaves = true; __bh.touch(); return true; })()`);
        }
        await app.js(`(() => { __bh.game.pause(false); return true; })()`);
        await app.js(`(() => { __bh.renderer.lighthouseGlintsOn = false; __bh.touch(); return true; })()`);
        await Bun.sleep(800);
        await app.snap(`${OUT}/glints-off.png`);
        await app.js(`(() => { __bh.renderer.lighthouseGlintsOn = true; __bh.touch(); return true; })()`);
        await app.js(`(() => { __bh.game.set("wxSpeed", 15); __bh.touch(); return true; })()`);
        await Bun.sleep(2500);
        const windy = await app.js<St & { glints: number; wind: number }>("__bh.lighthouses.state()");
        console.log(`  [glints windy] ${JSON.stringify({ glints: windy.glints, wind: windy.wind })}`);
        for (let i = 0; i < 3; i++) {
          await app.snap(`${OUT}/glints-windy-${i}.png`);
          await Bun.sleep(700);
        }
        // (in mist: 4 km of visibility — the paths dimmed with the lamps; three shots each, a rotating light's flash caught in one of them)
        await app.js(`(() => { __bh.game.set("wxSpeed", 6); __bh.game.set("wxVisibility", 4000); __bh.touch(); return true; })()`);
        await Bun.sleep(2500);
        for (let i = 0; i < 3; i++) {
          await app.snap(`${OUT}/glints-mist-${i}.png`);
          await Bun.sleep(700);
        }
        await app.js(`(() => { __bh.game.set("weather", "fair"); __bh.touch(); return true; })()`);
        checks.push(
          ["glints > 0 at night", calm.glints > 0],
          ["glints: the calm's wind read (≈ 2 m/s)", Math.abs(calm.wind - 2) < 0.6],
          ["glints: the strong wind read (≈ 15 m/s)", Math.abs(windy.wind - 15) < 1],
        );
        await app.stepDone(`${calm.glints} glints · wind ${calm.wind} → ${windy.wind}`);
      } else await app.stepDone("skipped");

      await app.step("4 · tour de jour (PH4)");
      if (PARTS.has("ph4")) {
        await setDate(DAY);
        await look("", "the lighthouse by day", 150_000);
        // (19 Dec: right after the night → day switch the tiles' requests are not out yet — dataSettled met at once, the shot
        // dim with ~150 relief tiles loading and the night's exposure: a second wait once they are out, then the exposure)
        await Bun.sleep(2000);
        await app.dataSettled("the lighthouse's ground by day", { maxMs: 60_000 });
        const gap = await app.exposureSettled(5000);
        console.log(`  exposure gap by day: ${gap.toFixed(3)} EV`);
        await app.shot(`${OUT}/ph4-tower-day.png`);
        const d1 = await log("day default");
        await look("{ dist: 150, up: 40 }", "the lighthouse from 150 m");
        await app.shot(`${OUT}/ph4-tower-day-150m.png`);
        const d2 = await log("day 150 m", false);
        checks.push(
          ["ph4 towers > 0", d1.towers > 0 && d2.towers > 0],
          ["ph4 by day lamps 0", d1.lamps === 0 && d2.lamps === 0],
          ["ph4 by day beamsDrawn 0", d1.beamsDrawn === 0 && d2.beamsDrawn === 0],
        );
        await app.stepDone(
          `towers ${d1.towers}/${d2.towers} sunAlt ${d1.sunAlt} lamps ${d1.lamps}/${d2.lamps} beams ${d1.beamsDrawn}/${d2.beamsDrawn}`,
        );
      } else await app.stepDone("skipped");

      await app.step("5 · patrimoine (PH6)");
      if (PARTS.has("ph6")) {
        await setDate(DAY);
        const list = await app.js<{ qid: string; name: string; height: number }[]>(`__bh.lighthouses.heritage()`);
        console.log(`  heritage: ${list.length}`);
        checks.push(["ph6 ten listed", list.length === 10]);
        const seen: string[] = [];
        for (const H of list) {
          if (PH6_SITES && !PH6_SITES.has(H.qid)) continue;
          const r = await app.js<{ id: string; name: string }[]>(`__bh.lighthouses.find(${JSON.stringify(H.name)}, 3)`);
          const card = r?.length
            ? await app.js<{ heritage?: unknown; height: number } | null>(`__bh.lighthouses.info(${JSON.stringify(r[0]!.id)})`)
            : null;
          console.log(`  [${H.qid}] ${H.name} → ${JSON.stringify(r?.[0])} heritage ${!!card?.heritage} h ${card?.height}`);
          checks.push([`ph6 ${H.qid} found, its card heritage`, !!card?.heritage]);
          if (!r?.length) continue;
          const why = await app.js<string | null>(`__bh.lighthouses.look(${JSON.stringify(r[0]!.id)})`);
          expect(why).toBeNull();
          await Bun.sleep(2000);
          // (a first site's cold load — relief, then the scenery's forest — can pass 90 s; a slow layer around the tower is said,
          // not fatal: the shot is of the tower)
          const settle = async (label: string, maxMs: number) => {
            try {
              await app.dataSettled(label, { maxMs });
            } catch (e) {
              console.log(`  ! ${label} not settled: ${(e as Error).message}`);
            }
          };
          await settle(`${H.name} by day`, 180_000);
          await Bun.sleep(2000);
          await settle(`${H.name}'s ground`, 60_000);
          await app.exposureSettled(5000);
          await app.shot(`${OUT}/ph6-${H.qid}.png`);
          const st = await log(`ph6 ${H.qid}`, false);
          const hs = st as St & { heritage: number; masks: number };
          const ok = hs.heritage >= 1;
          checks.push([`ph6 ${H.qid} drawn`, ok], [`ph6 ${H.qid} buildings masked under the heritage towers`, hs.masks === hs.heritage]);
          if (ok) seen.push(H.qid);
          // (a closer shot, the default one often small and against the light: the tower's foot and its bands judged there)
          const near = await app.js<string | null>(
            `__bh.lighthouses.look(${JSON.stringify(r[0]!.id)}, { dist: ${3 * H.height}, up: ${H.height * 0.5} })`,
          );
          expect(near).toBeNull();
          await Bun.sleep(1500);
          await settle(`${H.name} near`, 30_000);
          await app.exposureSettled(5000);
          await app.shot(`${OUT}/ph6-${H.qid}-near.png`);
          console.log(`  [${H.qid}] maskedBuildings ${JSON.stringify(await app.js(`__bh.renderer.maskedBuildings()`))}`);
        }
        await app.stepDone(`heritage drawn: ${seen.length} (${seen.join(", ")})`);
      } else await app.stepDone("skipped");

      await app.step("6 · scanner et fiche (PH7)");
      if (PARTS.has("ph7")) {
        const settle = async (label: string, maxMs: number) => {
          try {
            await app.dataSettled(label, { maxMs });
          } catch (e) {
            console.log(`  ! ${label} not settled: ${(e as Error).message}`);
          }
        };
        // (a) the scanner's ident labels at dusk, 4 km out: the lighthouse within the held scan's reach, its mark `lh:<id>`
        await setDate(NIGHT);
        const why = await app.js<string | null>(`__bh.lighthouses.look(${id}, { dist: 4000, up: 40 })`);
        expect(why).toBeNull();
        await Bun.sleep(2000);
        await settle("the lighthouse from 4 km", 150_000);
        await app.js(`(__bh.scanner.pose(null), __bh.scanner.stop(), __bh.scanner.hold(true, "ident"), 1)`);
        // (the held scan eased in over 0.9 s, its front then out to its reach)
        await Bun.sleep(4000);
        const sc = await app.js<{
          held: boolean;
          mode: string;
          drawn: boolean;
          fronts: { waveR: number; waveWidth: number; heldR: number } | null;
          near: { id: string; name: string; d: number; ch: string }[];
          labelsOn: boolean;
        }>(`(() => { const s = __bh.scanner.state(); return { held: s.held, mode: s.mode, drawn: s.drawn,
          fronts: __bh.renderer.scanFronts ?? null, labelsOn: __bh.settings.scannerLabels,
          near: __bh.lighthouses.near(3).map((x) => ({ id: x.id, name: x.name, d: Math.round(x.d), ch: x.lights?.map((l) => l.character + " " + l.range + "M").join(" | ") })) }; })()`);
        console.log(`  [ph7 scanner] ${JSON.stringify(sc)}`);
        await app.shot(`${OUT}/ph7-scanner.png`);
        const mine = sc.near.find((n) => JSON.stringify(n.id) === id);
        // (the overlay's labels are not readable from __bh — ViewOverlay is not exposed —: the label is judged on the shot; here the
        // conditions it is drawn under, scanner/labels.ts scanLabels: ident held, the mark within the held front's reach and 40 km)
        checks.push(
          ["ph7 scanner held in ident", sc.held && sc.mode === "ident" && sc.drawn],
          ["ph7 scanner labels on", sc.labelsOn],
          [
            "ph7 the lighthouse within the held front's reach and 40 km",
            !!mine && !!sc.fronts && mine.d <= sc.fronts.heldR && mine.d <= 40_000,
          ],
        );
        await app.js(`(__bh.scanner.stop(), 1)`);
        await Bun.sleep(1000);

        // (b) the card by the API: open, its rows, closed
        const opened = await app.js<string | null>(`__bh.lighthouses.card(${id})`);
        console.log(`  card(${id}) →`, opened);
        await Bun.sleep(800);
        const card = await app.js<{ shown: string | null; text: string; rows: number; look: boolean }>(`(() => {
          const el = document.querySelector("[data-testid=gis-lighthouse]");
          return { shown: __bh.lighthouses.state().card, text: el?.textContent ?? "", rows: el?.querySelectorAll("tr, dt, .row").length ?? 0,
            look: !!document.querySelector("[data-testid=gis-lighthouse-look]") };
        })()`);
        console.log(`  [ph7 card] shown ${card.shown} rows ${card.rows} look ${card.look}\n  text: ${card.text}`);
        await app.shot(`${OUT}/ph7-card.png`);
        checks.push(
          ["ph7 card() null", opened === null],
          ["ph7 state().card the id", JSON.stringify(card.shown) === id],
          ["ph7 card has Fl(2)", card.text.includes("Fl(2)")],
          ["ph7 card has 32 M", card.text.includes("32 M")],
          ["ph7 card has its ⌖ button", card.look],
        );
        await app.js(`__bh.lighthouses.card(null)`);
        await Bun.sleep(500);
        const closed = await app.js<{ shown: string | null; dom: boolean }>(
          // (the panel's card element is kept, hidden and emptied, its data-testid left as it was — ui/gis-panel.ts renderCardBody —:
          // closed means no visible card with the lighthouse's text)
          `(() => { const el = document.querySelector("[data-testid=gis-lighthouse]");
            return { shown: __bh.lighthouses.state().card, dom: !!el && !el.hidden && !!el.textContent?.includes("Fl(2)") }; })()`,
        );
        console.log(`  [ph7 card closed] ${JSON.stringify(closed)}`);
        checks.push(["ph7 card(null) closes", closed.shown === null && !closed.dom]);

        // (b) a real click on the tower by day, the GIS panel open, no craft out: its card opened
        await setDate(DAY);
        const why2 = await app.js<string | null>(`__bh.lighthouses.look(${id})`);
        expect(why2).toBeNull();
        await Bun.sleep(2000);
        await settle("the lighthouse by day", 150_000);
        await Bun.sleep(2000);
        await settle("the lighthouse's ground by day", 60_000);
        await app.exposureSettled(5000);
        const gisWhy = await app.js<string | null>(`__bh.gis.open(true)`);
        console.log("  gis.open →", gisWhy);
        await Bun.sleep(1500);
        // (the tower's pixels found where the visibility pass drew its instance `lh:<id>#n` — a grid about the centre, look() aims at it)
        const want = `lh:${hit!.id}`;
        const px = await app.js<{ fx: number; fy: number; key: string; hits: number } | null>(`(async () => {
          const hits = [];
          for (let fy = 0.2; fy <= 0.8001; fy += 0.025)
            for (let fx = 0.35; fx <= 0.65001; fx += 0.0125) {
              const s = await __bh.renderer.surfaceAt(fx, fy);
              const key = s?.craft != null ? __bh.renderer.ship.instanceKey(s.craft) : null;
              if (key && key.startsWith(${JSON.stringify(want)} )) hits.push({ fx, fy, key });
            }
          if (!hits.length) return null;
          const cx = hits.reduce((a, h) => a + h.fx, 0) / hits.length, cy = hits.reduce((a, h) => a + h.fy, 0) / hits.length;
          hits.sort((a, b) => Math.hypot(a.fx - cx, a.fy - cy) - Math.hypot(b.fx - cx, b.fy - cy));
          return { ...hits[0], hits: hits.length };
        })()`);
        console.log(`  [ph7 tower pixels] ${JSON.stringify(px)}`);
        checks.push(["ph7 the tower's instance found on screen", !!px]);
        let clicked: string | null = null;
        for (let k = 0; k < 2 && px && clicked === null; k++) {
          const at = await app.js<{ x: number; y: number; top: string }>(`(() => {
            const r = document.querySelector("canvas").getBoundingClientRect();
            const x = r.left + ${px.fx} * r.width, y = r.top + ${px.fy} * r.height;
            const e = document.elementFromPoint(x, y);
            return { x, y, top: e ? e.tagName + (e.id ? "#" + e.id : "") : "none" };
          })()`);
          console.log(`  [ph7 click ${k + 1}] at ${at.x.toFixed(0)},${at.y.toFixed(0)} over ${at.top}`);
          await app.mouse("move", at.x, at.y);
          await app.mouse("down", at.x, at.y);
          await Bun.sleep(60);
          await app.mouse("up", at.x, at.y);
          for (let w = 0; w < 20 && clicked === null; w++) {
            await Bun.sleep(250);
            clicked = await app.js<string | null>(`__bh.lighthouses.state().card`);
          }
        }
        const after = await app.js<string>(`document.querySelector("[data-testid=gis-lighthouse]")?.textContent ?? ""`);
        console.log(`  [ph7 click] card ${clicked}\n  text: ${after}`);
        await app.shot(`${OUT}/ph7-click.png`);
        checks.push(["ph7 a click on the tower opens its card", JSON.stringify(clicked) === id && after.includes("Fl(2)")]);
        await app.js(`(__bh.lighthouses.card(null), __bh.gis.open(false), 1)`);
        await app.stepDone(`scanner d ${mine?.d} ≤ heldR ${sc.fronts?.heldR?.toFixed(0)} · card ${card.shown} · click ${clicked}`);
      } else await app.stepDone("skipped");

      await app.step("7 · erreurs");
      console.log("  errors:", JSON.stringify(app.cdp.errors));
      console.log("  checks:", JSON.stringify(checks));
      expect(checks.filter(([, ok]) => !ok).map(([n]) => n)).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  2_400_000,
);
