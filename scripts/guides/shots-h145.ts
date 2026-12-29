// The H145's guide: its pictures (scripts/guide-shots.ts h145).
// The places are the rescues' own (src/heli/tasks.ts) and the e2e's (tests/e2e/heli-*.e2e.test.ts): Chamonix, the Timone's roof, the sea off Hyères.
import type { ShotList, Tour } from "../guide-shots";

const DAY = "2026-07-10T08:30:00Z";
const NIGHT = "2026-06-21T22:30:00Z";
const DZ = { lat: 45.93893, lon: 6.89584 };
const CLIMBER = { lat: 45.905, lon: 6.942 };
const TIMONE = { lat: 43.28973, lon: 5.40257 };

/** steps of a sixtieth by hand until `cond` (N() its state), `most` seconds of flight at the most */
const until = async (t: Tour, cond: string, most: number) => {
  const r = await t.js<
    boolean | string
  >(`(async () => { __bh.freeze(true); window.__guideGel = true; const N = () => __bh.heli.state(); let i = 0;
    for (; i < ${most} * 60 && !(${cond}); i++) { __bh.step(1 / 60); if (i % 60 === 59) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } }
    const s = N(); return i < ${most} * 60 ? true : JSON.stringify({ agl: s.agl, ahead: s.ahead, go: s.go, on: s.on, lost: s.lost, line: s.line, task: s.task }); })()`);
  if (r !== true) console.log(`    jamais « ${cond} » : ${r}`);
};
interface At {
  lat: number;
  lon: number;
  /** over the ground there [m] */
  over: number;
  hdg: number;
  speed?: number;
}
/** in the air there: high first, for its ground to come in, then at its height */
const air = async (t: Tour, at: At) => {
  await t.freeze();
  const put = (h: string, speed: number) =>
    t.js<string | null>(`__bh.heli.air({ lat: ${at.lat}, lon: ${at.lon}, h: ${h}, hdg: ${at.hdg}, speed: ${speed} })`);
  await put("3600", 0);
  await t.ready(50_000);
  const G = "((s) => s.h - s.agl)(__bh.heli.state())";
  for (const over of [Math.max(at.over, 150), at.over]) {
    const why = await put(`${G} + ${over}`, over === at.over ? (at.speed ?? 0) : 0);
    if (why) console.log(`    ${why}`);
    await t.step(2);
    await t.ready(25_000);
  }
  await put(`${G} + ${at.over}`, at.speed ?? 0);
  await t.step(20);
};
const day = (t: Tour, date = DAY) =>
  t.js(`(__bh.game.setDate("${date}"), __bh.game.set("weather", "fair"), __bh.game.set("earthClouds", 0.2), __bh.settings.wind = 0, 1)`);
/** the pointer out of the way: no tooltip */
const pointer = (t: Tour) => t.app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1915, y: 700 });
/** a plan over the glacier, shown on its maps */
const PLAN = `(() => { const c = __bh.camera; c.nav.route.wps = [{ name: "LES BOIS", lat: 45.93893, lon: 6.89584 }, { name: "MER DE GLACE", lat: 45.905, lon: 6.942 }, { name: "HELBRONNER", lat: 45.8453, lon: 6.933 }];
  c.routeChanged?.(); return 1; })()`;
/** in cruise up the valley of Chamonix, its autopilot holding all */
const croisiere = async (t: Tour) => {
  await day(t);
  await air(t, { lat: 45.898, lon: 6.836, over: 700, hdg: 48, speed: 50 });
  await t.js(`(__bh.heli.ap(), 1)`);
  await t.step(60);
};
/** in the hover over the DZ des Bois */
const stationnaire = async (t: Tour, over = 18, hdg = 200) => {
  await day(t);
  await air(t, { ...DZ, over, hdg });
  await until(t, "N().holds.place && N().holds.height", 20);
};
const MOUNTAIN = "__bh.heli.state().task";
/** the rescue on the Mer de Glace begun, on its skids, its ground in */
const secours = async (t: Tour) => {
  await t.freeze(false);
  let said = "";
  for (let k = 0; k < 40 && !said.includes("—"); k++) {
    said = await t.js<string>(`__bh.heli.task("mountain")`);
    if (!said.includes("—")) await t.wait(1000);
  }
  await t.app.waitFor("(__bh.touch(), !__bh.heli.state().waits)", 50_000);
  await t.freeze();
  await t.js(`(__bh.settings.wind = 0, 1)`);
};
const say = (t: Tour, js: string) => t.js<string>(js).then((s) => console.log(`    ${s}`));
const close = (t: Tour) => t.close();
/** behind it, where its head-up display shows (in the seat its own screens do) */
const hud = async (t: Tour) => {
  await t.js("(__bh.camera.setFov(60), __bh.camera.setLook(0, 0), 1)");
  await t.mount("chase");
};

export default {
  hash: "scene=game:interstellar",
  debut: async (t) => {
    await t.set({ damage: false, wind: 0, hints: false });
    await t.craft("h145");
    await t.app.waitFor(`(__bh.touch(), !!__bh.heli.state() && !!__bh.renderer.ship.meshes["h145"])`, 90_000);
    await t.set({ shipMount: "cockpit" });
    await pointer(t);
  },
  shots: [
    // ---- in cruise over Chamonix: outside, the way, the seat's plates
    // (the opening picture in the evening's light from the side, Mont Blanc behind it)
    {
      name: "heros",
      nu: true,
      coupe: { x: 0, y: 150, w: 1600, h: 900 },
      do: async (t) => {
        await day(t, "2026-07-10T17:30:00Z");
        await air(t, { lat: 45.925, lon: 6.86, over: 1300, hdg: 48, speed: 50 });
        await t.js(`(__bh.heli.ap(), 1)`);
        await t.step(60);
        await t.around(140, 1, 19, 42);
        await t.ready();
      },
    },
    {
      name: "hud-route",
      do: async (t) => {
        await croisiere(t);
        await t.js(PLAN);
        await say(t, `__bh.heli.go({ lat: 45.983, lon: 6.927, name: "Argentière", land: true })`);
        await until(t, "N().ahead > 55", 60);
        await hud(t);
        await t.pieces();
      },
    },
    {
      name: "poste",
      nu: true,
      do: async (t) => {
        await croisiere(t);
        await t.js(PLAN);
        await t.look(-26, -14, 78);
      },
    },
    { name: "fnd", avant: "poste", nu: true, do: (t) => t.look(-10, -13.5, 21) },
    { name: "vms", avant: "poste", nu: true, do: (t) => t.look(-26, -12, 21) },
    { name: "navd", avant: "poste", nu: true, do: (t) => t.look(-43, -8, 18) },
    // (its lamps' test: all lit)
    {
      name: "alarmes",
      avant: "poste",
      nu: true,
      do: async (t) => (await t.js(`(__bh.heli.switch("warningTest", 1), 1)`), await t.look(-28, -1.5, 13)),
      apres: async (t) => void (await t.js(`(__bh.heli.switch("warningTest", 0), 1)`)),
    },
    { name: "navigateurs", avant: "poste", nu: true, do: (t) => t.look(-34, -31, 24) },
    { name: "console", avant: "poste", nu: true, do: (t) => t.look(-55, -48, 20) },
    { name: "plafond", avant: "poste", nu: true, do: (t) => t.look(-97, 43, 42) },
    // ---- the hover, the wheel, the panels
    {
      name: "hud-stationnaire",
      do: async (t) => {
        await t.js("(__bh.camera.nav.route.wps = [], __bh.camera.routeChanged?.(), 1)");
        await stationnaire(t);
        await hud(t);
        await t.pieces();
        // (what the key B says here: the guide's note on the floats' key)
        const said =
          await t.js(`(() => { __bh.heli.switch("floats", 1); dispatchEvent(new KeyboardEvent("keydown", { code: "KeyB", key: "b", bubbles: true }));
          return [...document.querySelectorAll(".sp-toasts, [class*=toast]")].map((e) => e.textContent).join(" | "); })()`);
        console.log(`    touche B : ${said} · flotteurs ${await t.js("__bh.heli.state().floats + ' ' + __bh.camera.heliRun.swelling")}`);
        await t.js(`(__bh.heli.switch("floats", 0), 1)`);
        await t.wait(9000);
      },
    },
    { name: "roue", avant: "hud-stationnaire", vite: true, do: (t) => t.wheel(), apres: close },
    { name: "roue-seul", avant: "hud-stationnaire", vite: true, do: (t) => t.wheel("Voler tout seul"), apres: close },
    { name: "roue-pa", avant: "hud-stationnaire", vite: true, do: (t) => t.wheel("Pilote automatique"), apres: close },
    { name: "roue-travail", avant: "hud-stationnaire", vite: true, do: (t) => t.wheel("Au travail"), apres: close },
    {
      name: "hub",
      avant: "hud-stationnaire",
      vite: true,
      do: async (t) => (await t.wheel("Navigation", "Préparer un vol"), await t.wait(1200)),
      apres: close,
    },
    {
      name: "defis",
      avant: "hud-stationnaire",
      vite: true,
      do: async (t) => (await t.wheel("École et secours", "Tous les défis"), await t.wait(1200)),
      apres: async (t) => (await close(t), await pointer(t)),
    },
    {
      name: "crochet",
      nu: true,
      do: async (t) => {
        await stationnaire(t, 11, 60);
        await say(t, `__bh.heli.hook("crate")`);
        await t.js(`(__bh.heli.ap({ crht: 26 }), 1)`);
        await until(t, "N().radar > 25", 40);
        await t.step(60);
        await t.around(125, 3, 31, 45);
      },
    },
    {
      name: "autorotation",
      do: async (t) => {
        await day(t);
        await air(t, { lat: 45.9, lon: 6.84, over: 420, hdg: 48, speed: 45 });
        await t.js(`(__bh.heli.engine(1, false), __bh.heli.engine(2, false), 1)`);
        // (from his seat: the warning panel lit, the VMS page's messages, what the screen says)
        await until(t, `N().fall === "glide" && N().climb < -8`, 12);
        await t.pieces();
      },
    },
    // ---- the rescue
    {
      name: "secours-depart",
      do: async (t) => {
        await secours(t);
        await hud(t);
        await t.pieces();
      },
    },
    {
      name: "secours",
      avant: "secours-depart",
      do: async (t) => {
        await say(t, "__bh.heli.takeoff()");
        await until(t, "N().task.step >= 2 && !N().go", 40);
        await air(t, { lat: CLIMBER.lat + 0.0024, lon: CLIMBER.lon - 0.0024, over: 90, hdg: 145 });
        await until(t, "N().holds.place", 20);
        await hud(t);
        await t.ready();
        await t.pieces();
      },
    },
    {
      name: "treuil",
      avant: "secours",
      nu: true,
      do: async (t) => {
        await say(t, `__bh.heli.go({ lat: ${CLIMBER.lat}, lon: ${CLIMBER.lon}, name: "PERSON", hover: 15 })`);
        await until(t, `N().task.say.startsWith("G")`, 90);
        await say(t, `__bh.heli.hoist("out")`);
        await until(t, "N().line && N().line.length > 9", 30);
        await t.around(-115, 4, 27, 66);
      },
    },
    {
      name: "treuil-hud",
      avant: "treuil",
      do: async (t) => {
        await until(t, `N().task.person === "harnessed"`, 60);
        await say(t, `__bh.heli.hoist("in")`);
        await t.step(30);
        await hud(t);
        console.log(`    ${JSON.stringify(await t.js(MOUNTAIN))}`);
        await t.pieces();
      },
      apres: async (t) => void (await t.js(`(__bh.heli.task(null), 1)`)),
    },
    // ---- a roof, a ship, the water
    {
      name: "toit",
      nu: true,
      do: async (t) => {
        await day(t, "2026-07-10T15:30:00Z");
        await air(t, { lat: TIMONE.lat + 0.0008, lon: TIMONE.lon + 0.0006, over: 60, hdg: 210 });
        await say(t, `__bh.heli.go({ lat: ${TIMONE.lat}, lon: ${TIMONE.lon}, name: "La Timone", land: true })`);
        await until(t, "N().onGround && !N().go", 90);
        await t.around(140, 16, 34, 50);
        await t.ready();
        console.log(`    posé sur : ${await t.js("__bh.heli.state().on")}`);
      },
    },
    {
      name: "pont",
      nu: true,
      do: async (t) => {
        await day(t, "2026-07-10T15:30:00Z");
        await t.js(`(__bh.camera.carrierSpawn("ford", { lat: 42.98, lon: 6.32, heading: 110, speed: 10, seed: 2 }), 1)`);
        await air(t, { lat: 42.982, lon: 6.316, over: 45, hdg: 110 });
        let said = "";
        for (let k = 0; k < 40 && !/Ford/.test(said); k++) {
          await t.step(2);
          said = await t.js<string>(`__bh.heli.ship("ford")`);
          await t.wait(500);
        }
        console.log(`    ${said}`);
        await until(t, "N().onGround && !N().go", 150);
        await t.around(130, 13, 48, 50);
        await t.ready();
        console.log(`    posé sur : ${await t.js("__bh.heli.state().on")}`);
      },
    },
    {
      name: "flotteurs",
      nu: true,
      do: async (t) => {
        await day(t, "2026-07-10T15:30:00Z");
        await air(t, { lat: 42.97, lon: 6.3, over: 8, hdg: 200 });
        await say(t, `__bh.heli.switch("floats", 1)`);
        await t.js(`(__bh.camera.keys.add("ArrowDown"), 1)`);
        await until(t, `N().on === "water" && N().floats === 1`, 40);
        await t.js(`(__bh.camera.keys.clear(), 1)`);
        await until(t, "Math.abs(N().climb) < 0.05", 8);
        await t.around(60, 6, 17, 50);
        await t.ready();
      },
    },
    // ---- by night, in the valley
    {
      name: "projecteur",
      do: async (t) => {
        await day(t, NIGHT);
        await air(t, { lat: 45.9, lon: 6.812, over: 70, hdg: 50 });
        await t.js(`(__bh.heli.switch("floats", 0), __bh.heli.search(true), 1)`);
        await t.look(8, -14, 60);
        await t.ready();
        await t.wait(2500);
      },
    },
  ],
} satisfies ShotList;
