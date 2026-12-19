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
// At each shot `__bh.lighthouses.state()` (lamps, lit, towers, beamsDrawn, sunAlt, visibility) logged. `PH_PARTS` picks the parts
// (comma list of ph3, ph5, ph4, ph6; default all). Shots in docs/progress/phares/.
// Duration: ~3–4 min without ph6 (this Mac, headless; the Ouessant relief up to 150 s on a first load); ph6 ~30–90 s a site.
// Done when: the shots taken, lamps > 0 and lit ≤ lamps, beamsDrawn > 0 at night with the beams on and 0 with them off, by day
// (Sun over +0.5°) lamps === 0 and beamsDrawn === 0 with towers > 0, each heritage site's card a heritage one and state().heritage
// ≥ 1 there, no console error.
afterAll(stopServer);

const OUT = "docs/progress/phares";
const NIGHT = process.env.PH_DATE ?? "2026-12-19T22:30:00Z";
const DAY = process.env.PH_DAY ?? "2026-12-19T12:00:00Z";
const PARTS = new Set((process.env.PH_PARTS ?? "ph3,ph5,ph4,ph6").split(","));
const PH6_SITES = process.env.PH6_SITES ? new Set(process.env.PH6_SITES.split(",")) : null;

test.skipIf(!E2E)(
  "lighthouses: lamps and beams at night, tower by day",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    try {
      app.steps(["1 · le phare", "2 · feux (PH3)", "3 · faisceaux (PH5)", "4 · tour de jour (PH4)", "5 · patrimoine (PH6)", "6 · erreurs"]);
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
        await look("{ dist: 15000, up: 50 }", "the coast");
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

      await app.step("6 · erreurs");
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
