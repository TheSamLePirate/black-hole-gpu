// The EC130's guide: its pictures (scripts/guide-shots.ts ec130).
import type { ShotList, Tour } from "../guide-shots";

const BLANC = { lat: 45.905, lon: 6.875, h: 3150, hdg: 40, speed: 45 };
const DZ = { lat: 45.93893, lon: 6.89584 };
const TIMONE = { lat: 43.28973, lon: 5.40257 };
const ENVAU = { lat: 43.1965, lon: 5.4985 };

/** in the air there, balanced, the time held; the hour (UTC) */
const vol = async (t: Tour, p: { lat: number; lon: number; h: number; hdg: number; speed: number }, date: string, clouds = 0.12) => {
  await t.freeze();
  await t.js(`(() => { __bh.game.setDate("${date}"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", ${clouds}); __bh.settings.wind = 0;
    __bh.heli.tour(null); __bh.heli.mode("gtc"); return __bh.heli.air(${JSON.stringify(p)}); })()`);
  await t.ready();
  await t.js(`(__bh.heli.air(${JSON.stringify(p)}), 1)`);
  await t.step(20);
};
/** stepped by hand until `cond` on its state N (at most `max` s); what it is then, printed */
const jusque = async (t: Tour, cond: string, max: number) => {
  const r = await t.js<string>(`(async () => { const N = () => __bh.heli.state(); let i = 0;
    for (; i < ${max} * 60 && !(${cond}); i++) { __bh.step(1 / 60); if (i % 90 === 89) await new Promise((q) => requestAnimationFrame(q)); }
    const n = N(); return (i < ${max} * 60 ? "atteint" : "NON ATTEINT") + " en " + Math.round(i / 60) + " s : " + JSON.stringify({ agl: n.agl, ahead: n.ahead, climb: n.climb, on: n.on, lost: n.lost, fall: n.fall, go: n.go, fuel: n.fuel }); })()`);
  console.log(`    ${r}`);
};
/** the seat's look at a point of the cockpit: its true direction from the pilot's eye (the look is told from 8° under the horizon) */
const vise = async (t: Tour, yaw: number, pitch: number, fov: number) => {
  // (the pointer out of the way: no tooltip)
  await t.app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1915, y: 700 });
  await t.look(yaw, pitch + 8, fov);
};
/** what the picture shows of the cockpit: each object's middle [% of the picture] */
const reperes = async (t: Tour) => {
  const l = await t.js<string[]>(`(() => { const c = __bh.camera.cockpit.input, S = new Map();
    for (let j = 0; j <= 100; j++) for (let i = 0; i <= 160; i++) { const x = i / 80 - 1, y = 1 - j / 50; const h = c.target(x, y); const o = h?.kind === "screen" ? h.name : c.lastHit?.object; if (!o) continue;
      const a = S.get(o) ?? [0, 0, 0]; a[0] += i / 1.6; a[1] += j; a[2]++; S.set(o, a); }
    return [...S].map(([o, a]) => o + " @" + (a[0] / a[2]).toFixed(1) + "," + (a[1] / a[2]).toFixed(1) + " (" + a[2] + ")"); })()`);
  console.log(`    objets : ${l.join(" · ")}`);
};
const page = (t: Tour, js: string) =>
  t.js(`(() => { const D = __bh.heliDeck, V = D.pages.vemd, G = D.pages.gtn[0]; ${js}; __bh.step(1 / 30); return 1; })()`);

export default {
  debut: async (t) => {
    await t.set({ damage: false, landingLights: false });
    await t.craft("ec130");
    await t.app.waitFor("!!__bh.camera.flownHeli() && !!__bh.renderer.ship.meshes.ec130", 90_000);
  },
  shots: [
    {
      name: "heros",
      nu: true,
      do: async (t) => {
        await vol(t, BLANC, "2026-07-10T15:40:00Z");
        await t.around(140, 3, 13, 42);
        await t.ready();
      },
    },
    { name: "exterieur", avant: "heros", nu: true, do: (t) => t.around(98, 6, 11, 42) },
    { name: "poste", avant: "heros", nu: true, do: async (t) => (await vise(t, 12, -26, 62), await reperes(t)) },
    { name: "cadrans", avant: "heros", nu: true, do: async (t) => (await vise(t, 8, -26, 24), await reperes(t)) },
    {
      name: "voyants",
      avant: "heros",
      nu: true,
      do: async (t) => {
        await t.js(`(__bh.heli.switch("warningTest", 1), 1)`);
        await t.step(4);
        await vise(t, 6, -20, 11);
        await reperes(t);
      },
      apres: async (t) => void (await t.js(`(__bh.heli.switch("warningTest", 0), 1)`)),
    },
    {
      name: "vemd",
      avant: "heros",
      nu: true,
      do: async (t) => {
        await page(t, `V.page = "VEHICLE"`);
        await vise(t, 23, -22, 14);
        await reperes(t);
      },
    },
    {
      name: "vemd-poids",
      avant: "heros",
      nu: true,
      do: async (t) => (await page(t, `V.page = "WEIGHT"`), await vise(t, 22.2, -24.8, 7)),
    },
    {
      name: "navigateur",
      avant: "heros",
      nu: true,
      do: async (t) => {
        await page(t, `V.page = "VEHICLE"; G.page = "MAP"; G.range = 15`);
        await t.js(`(() => { const N = __bh.camera.nav, R = N.route; R.wps.length = 0;
          R.wps.push({ name: "CHAMONIX", lat: 45.9389, lon: 6.8958 }, { name: "AIG. DU MIDI", lat: 45.8789, lon: 6.8876 }, { name: "SALLANCHES", lat: 45.936, lon: 6.636 }); __bh.camera.routeChanged(); return 1; })()`);
        await t.step(20);
        await vise(t, 24, -30, 11);
        await reperes(t);
      },
    },
    { name: "console", avant: "heros", nu: true, do: async (t) => (await vise(t, 26, -42, 26), await reperes(t)) },
    { name: "interrupteurs", avant: "heros", nu: true, do: async (t) => (await vise(t, 29, -52, 15), await reperes(t)) },
    {
      name: "disjoncteurs",
      avant: "heros",
      nu: true,
      do: async (t) => {
        await t.js(`(__bh.heliDeck.props["heli/cb/14"] = 1, 1)`);
        await t.step(4);
        await vise(t, 35, -58, 15);
        await reperes(t);
      },
      apres: async (t) => void (await t.js(`(__bh.heliDeck.props["heli/cb/14"] = 0, 1)`)),
    },
    { name: "plafond", avant: "heros", nu: true, do: async (t) => (await vise(t, 48, 11, 42), await reperes(t)) },
    {
      name: "hud-croisiere",
      avant: "heros",
      do: async (t) => {
        await vol(t, { ...BLANC, hdg: 235, lat: 45.93, lon: 6.92 }, "2026-07-10T15:40:00Z");
        await t.js(`(__bh.heli.ap(), 1)`);
        await t.mount("chase");
        await t.step(30);
        await t.pieces();
      },
    },
    { name: "roue", avant: "hud-croisiere", vite: true, do: (t) => t.wheel(), apres: (t) => t.close() },
    { name: "roue-seul", avant: "hud-croisiere", vite: true, do: (t) => t.wheel("Voler tout seul"), apres: (t) => t.close() },
    {
      name: "hub",
      avant: "hud-croisiere",
      vite: true,
      do: async (t) => {
        await t.wheel("Navigation", "Préparer un vol");
        await t.app.waitFor(`!!document.querySelector("[data-testid=flight-hub]")`, 8000);
        await t.wait(500);
      },
      apres: (t) => t.close(),
    },
    {
      name: "autorotation",
      avant: "heros",
      do: async (t) => {
        await vol(t, { lat: 45.925, lon: 6.86, h: 1900, hdg: 50, speed: 45 }, "2026-07-10T15:40:00Z");
        await t.js(`(__bh.heli.switch("engine1", 0), 1)`);
        await jusque(t, `N().fall === "glide" && N().climb < -7`, 12);
        await t.look(4, -4, 66);
        await t.step(4);
        await t.pieces();
      },
    },
    {
      name: "ecole",
      avant: "heros",
      do: async (t) => {
        await t.js(
          `(() => { const D = Math.PI / 180; __bh.camera.heliSet({ lat: ${DZ.lat} * D, lon: ${DZ.lon} * D, heading: 215 * D }); return 1; })()`,
        );
        await t.ready();
        await jusque(t, "!N().waits && N().onGround", 30);
        console.log(`    ${await t.js(`__bh.heli.task("hover")`)}`);
        await jusque(t, "!N().waits && N().onGround", 30);
        await t.js(`(__bh.heli.takeoff(), 1)`);
        await jusque(t, "N().agl > 4.2", 20);
        await t.js(`(__bh.heli.recover(), __bh.heli.apOff(), 1)`);
        await jusque(t, "N().holds.place", 12);
        await t.mount("chase");
        await t.step(20);
        await t.pieces();
      },
      apres: async (t) => void (await t.js(`(__bh.heli.task(null), 1)`)),
    },
    {
      name: "crochet",
      avant: "ecole",
      nu: true,
      do: async (t) => {
        await jusque(t, "N().holds.place", 10);
        console.log(`    ${await t.js(`__bh.heli.hook("crate")`)}`);
        await t.js(`(__bh.heli.ap({ crht: 22 }), 1)`);
        await jusque(t, "N().agl > 21", 40);
        await t.around(125, 6, 42, 42);
      },
      apres: async (t) => void (await t.js(`(__bh.heli.drop(), 1)`)),
    },
    {
      name: "nuit",
      nu: true,
      do: async (t) => {
        await vol(t, { lat: 45.9, lon: 6.812, h: 1190, hdg: 50, speed: 0 }, "2026-07-10T21:30:00Z", 0);
        await t.js(`(__bh.heli.ap({ crht: 70 }), __bh.heli.search(true), 1)`);
        await jusque(t, "Math.abs(N().radar - 70) < 3 && Math.abs(N().climb) < 0.5", 60);
        await t.around(22, 14, 40, 45);
        await t.ready();
      },
    },
    {
      name: "nuit-poste",
      avant: "nuit",
      nu: true,
      do: (t) => vise(t, 12, -24, 58),
      apres: async (t) => void (await t.js(`(__bh.heli.search(false), 1)`)),
    },
    {
      name: "calanques",
      nu: true,
      do: async (t) => {
        await vol(t, { ...ENVAU, h: 260, hdg: 235, speed: 45 }, "2026-07-10T15:30:00Z", 0.05);
        await t.around(130, 6, 15, 46);
        await t.ready();
      },
    },
    {
      name: "eau",
      avant: "calanques",
      nu: true,
      do: async (t) => {
        await t.js(
          `(() => { const s = __bh.heli.state(); __bh.heli.air({ lat: ${ENVAU.lat}, lon: ${ENVAU.lon}, h: s.h - s.agl + 9, hdg: 235, speed: 0 }); __bh.heli.switch("floats", 1); __bh.camera.keys.add("ArrowDown"); return 1; })()`,
        );
        await jusque(t, `N().on === "water" || N().lost`, 40);
        await t.js(`(__bh.camera.keys.clear(), 1)`);
        await jusque(t, "N().floats === 1", 8);
        await t.step(90);
        await t.around(125, 5, 14, 42);
      },
    },
    {
      name: "toit",
      nu: true,
      do: async (t) => {
        await vol(t, { lat: TIMONE.lat - 0.0012, lon: TIMONE.lon, h: 190, hdg: 10, speed: 5 }, "2026-07-10T15:30:00Z", 0.05);
        console.log(`    ${await t.js(`__bh.heli.go({ lat: ${TIMONE.lat}, lon: ${TIMONE.lon}, name: "La Timone", land: true })`)}`);
        await jusque(t, "N().onGround || N().lost", 150);
        await t.around(130, 14, 26, 45);
        await t.ready();
      },
    },
    {
      name: "titre",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.menu.title("plane"), 1)`);
        const row = `document.querySelector("[data-testid=title-flight-aircraft]")`;
        await t.app.waitFor(`!!${row}`, 20_000);
        for (let k = 0; k < 6; k++) {
          if (/EC130/.test((await t.js<string>(`${row}.textContent`)) ?? "")) break;
          await t.js(`(${row}.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })), 1)`);
          await t.wait(200);
        }
        const said = await t.js<string>(`${row}.textContent`);
        if (!/EC130/.test(said ?? "")) throw new Error(`titre : l'appareil choisi est « ${said} »`);
        await t.js(`(${row}.focus(), 1)`);
        await t.wait(1500);
      },
    },
  ],
} satisfies ShotList;
