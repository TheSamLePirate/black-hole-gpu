// The Endurance's guide: its pictures (scripts/guide-shots.ts endurance).
import type { ShotList, Tour } from "../guide-shots";

const REGLAGES = {
  showFps: false,
  dynamicResolution: false,
  pixelRatio: 1,
  dof: false,
  motionBlur: 0,
  traffic: false,
  autosave: false,
  keyHints: false,
  earthPipeline: "raster",
  earthSurface: "satellite",
  spaceFailures: "off",
};
/** the Sun's height over the craft's place on the Earth [°] */
const SOLEIL = `(() => { const g = __bh.sys.geodetic(), s = __bh.sys.subsolar("earth"), r = Math.PI / 180; if (!g) return -90;
  return Math.asin(Math.sin(g.lat * r) * Math.sin(s[0] * r) + Math.cos(g.lat * r) * Math.cos(s[0] * r) * Math.cos((g.lon - s[1]) * r)) / r; })()`;

/** a scene of ours, running then frozen, its settings the guide's; its message gone */
const scene = async (t: Tour, nom: string, attente = 2500) => {
  await t.freeze(false);
  await t.js(`(__bh.game.pause(false), __bh.game.preset(${JSON.stringify(nom)}), 1)`);
  await t.wait(attente);
  await t.set(REGLAGES);
  await t.wait(300);
};
/** the fleet's scene at an hour when the craft is in the Sun, `min` … `max` ° high */
const ensoleille = async (t: Tour, nom: string, min: number, max: number) => {
  for (let k = 0; k < 14; k++) {
    await t.js(`(__bh.setDate(${Date.UTC(2026, 9, 1, 12) + k * 7 * 60_000}), 1)`);
    await scene(t, nom, 1200);
    const el = await t.js<number>(SOLEIL);
    console.log(`    soleil à ${el.toFixed(0)}°`);
    if (el > min && el < max) return;
  }
};
/** the outside view turned until a direction of the flight's (camera's axes) stands at x, y on the picture (−1 … 1) */
const viser = async (t: Tour, dir: string, dist: number, fov: number, x: number, y: number) => {
  await t.around(0, 0, dist, fov);
  const best = await t.js<{ yaw: number; pitch: number; e: number }>(`(async () => {
    const o = __bh.camera.outside; let best = { yaw: 0, pitch: 0, e: 1e9 }; const k = Math.tan(${fov} * Math.PI / 360);
    for (let pitch = -75; pitch <= 75; pitch += 15) for (let yaw = 0; yaw < 360; yaw += 15) {
      Object.assign(o, { yaw, pitch }); __bh.step(1e-4); __bh.touch(); await new Promise((r) => requestAnimationFrame(r));
      const d = __bh.camera.flightInfo().dirs[${JSON.stringify(dir)}]; if (!d || d[2] <= 0.2) continue;
      const e = Math.hypot(d[0] / d[2] / k / 1.78 - ${x}, d[1] / d[2] / k - ${y}); if (e < best.e) best = { yaw, pitch, e }; }
    return best; })()`);
  console.log(`    ${dir} : ${JSON.stringify(best)}`);
  await t.around(best.yaw, best.pitch, dist, fov);
};
const carte = async (t: Tour, on: boolean) => {
  const now = await t.js<boolean>(`!!document.querySelector(".fc-root") && !document.querySelector(".fc-root").hidden`);
  if (now !== on) await t.app.press("KeyM");
  await t.wait(1500);
};
const onglet = (t: Tour, k: number) => t.js(`(document.querySelectorAll(".fc-tabs button")[${k}].click(), 1)`);
/** an operation of the flight computer planned, by its title */
const planifier = async (t: Tour, titre: string, dit: string) => {
  await t.js(`(() => { const r = [...document.querySelectorAll(".fc-op")].find((e) => e.querySelector(".fc-op-t")?.textContent.startsWith(${JSON.stringify(titre)}));
    if (!r) throw new Error("pas d'opération : " + [...document.querySelectorAll(".fc-op-t")].map((e) => e.textContent).join(" | ")); r.querySelector(".fc-go").click(); return 1; })()`);
  await t.app.waitFor(`/${dit}/i.test(document.querySelector(".fc-result .fc-card, .fc-result .fc-err")?.textContent ?? "")`, 60_000);
  await t.wait(1200);
  console.log(`    plan : ${await t.js<string>(`document.querySelector(".fc-result").textContent.slice(0, 400)`)}`);
};
/** the wheel, its sectors aimed from the window's own centre (whatever its size) */
const souris = (t: Tour, type: string, x: number, y: number) =>
  t.app.cdp.send("Input.dispatchMouseEvent", { type, x, y, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
const milieu = (t: Tour) => t.js<{ x: number; y: number }>("({ x: innerWidth / 2, y: innerHeight / 2 })");
const roue = async (t: Tour, ...chemin: string[]) => {
  const c = await milieu(t);
  await t.wheel();
  for (const p of chemin) {
    const l = await t.js<string[]>(`[...document.querySelectorAll("[data-testid=wheel] .rw-label b")].map((b) => b.textContent)`);
    const i = l.findIndex((x) => x.startsWith(p));
    if (i < 0) throw new Error(`pas de « ${p} » dans la roue : ${l.join(" | ")}`);
    const a = (i / l.length) * 2 * Math.PI;
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await souris(t, type, c.x + 150 * Math.sin(a), c.y - 150 * Math.cos(a));
    await t.wait(400);
  }
  await souris(t, "mouseMoved", c.x, c.y);
  await t.wait(300);
};
/** … closed with nothing picked (Tab let go over a sector does it: the Ranger was undocked so) */
const fermer = async (t: Tour) => {
  const c = await milieu(t);
  await souris(t, "mouseMoved", c.x, c.y);
  await t.app.press("Escape");
  await t.wait(200);
  await t.close();
};
const amarrer = (t: Tour, arret: string, max = 600) =>
  t
    .js<string>(`(() => { const c = __bh.camera; if (c.pilot.auto !== "dock") { c.pilot.auto = "none"; c.pilot.setAuto("dock"); }
    let i = 0; for (; i < 30 * ${max} && !(${arret}); i++) __bh.step(1 / 30); return (i / 30).toFixed(0) + " s"; })()`)
    .then((s) => console.log(`    ${s}`));

export default {
  debut: async (t) => {
    await t.set(REGLAGES);
  },
  shots: [
    {
      name: "hud-espace",
      do: async (t) => {
        await ensoleille(t, "Earth: the Endurance, 800 km up", 20, 62);
        await t.wait(6000);
        await t.freeze();
        await t.js(`(__bh.camera.ringRpm = 5, 1)`);
        await t.step(30 * 45);
        await t.mount("chase");
        await t.ready();
        await t.pieces();
      },
    },
    { name: "heros", avant: "hud-espace", nu: true, do: (t) => t.around(142, 16, 105, 42) },
    { name: "anneau", avant: "hud-espace", nu: true, do: (t) => t.around(180, 0, 92, 45) },
    { name: "profil", avant: "hud-espace", nu: true, do: (t) => t.around(90, 6, 92, 42) },
    { name: "moyeu", avant: "hud-espace", nu: true, do: (t) => t.around(150, 24, 34, 50) },
    {
      name: "cockpit",
      avant: "hud-espace",
      nu: true,
      do: async (t) => {
        await t.look(0, -20, 78);
        await t.ready(20_000);
      },
    },
    { name: "ecrans", avant: "cockpit", nu: true, do: (t) => t.look(0, -36, 46) },
    { name: "panneau-ap", avant: "cockpit", nu: true, do: (t) => t.look(36, -24, 36) },
    {
      name: "roue-systemes",
      avant: "hud-espace",
      vite: true,
      do: async (t) => (await t.mount("chase"), await roue(t, "Systèmes")),
      apres: fermer,
    },
    { name: "roue-flotte", avant: "hud-espace", vite: true, do: (t) => roue(t, "Flotte"), apres: fermer },
    { name: "roue", avant: "hud-espace", vite: true, do: (t) => roue(t), apres: fermer },
    {
      name: "ordinateur",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await carte(t, true);
        await onglet(t, 0);
        await t.js(`(() => { const op = [...document.querySelectorAll(".fc-op")].find((e) => e.querySelector(".fc-op-t")?.textContent.startsWith("Transfert de Hohmann"));
          const i = op.querySelector("input"); i.value = "1000"; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); return 1; })()`);
        await planifier(t, "Transfert de Hohmann", "1000 km");
        await t.pieces();
      },
    },
    {
      name: "carte-lune",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await carte(t, true);
        await onglet(t, 3);
        await t.js(`(() => { const l = [...document.querySelectorAll(".fc-dest")], b = l.find((e) => /^(La )?(Lune|Moon)/i.test(e.textContent.trim()));
          if (!b) throw new Error("pas de Lune : " + document.querySelector(".fc-root")?.textContent.slice(0, 600)); b.click(); return 1; })()`);
        await t.wait(500);
        await planifier(t, "Vers ", "lune|moon");
        await t.js(
          `([...document.querySelectorAll(".fc-result .fc-go")].find((b) => /PLAN/.test(b.textContent) && !/PLANIF/.test(b.textContent)).click(), 1)`,
        );
        await t.wait(6000);
      },
    },
    {
      name: "plan-mission",
      avant: "carte-lune",
      vite: true,
      do: async (t) => {
        await carte(t, false);
        await t.app.press("KeyO", "O", { shift: true });
        await t.wait(1500);
      },
      apres: async (t) => {
        await t.app.press("Escape");
        await t.js(`(__bh.camera.clearPlan?.(), 1)`);
      },
    },
    {
      name: "systemes",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.camera.systemsFail("rcsStuck"), 1)`);
        await t.step(10);
        await carte(t, true);
        await t.js(`(document.querySelector("[data-testid=tablet-systems]").click(), 1)`);
        await t.wait(1200);
      },
      apres: async (t) => {
        await t.js(`(document.querySelector("[data-testid=tablet-computer]").click(), 1)`);
        await carte(t, false);
      },
    },
    {
      name: "amarrage",
      nu: true,
      do: async (t) => {
        await ensoleille(t, "Earth: the Endurance tumbling, 300 km up", 20, 62);
        await t.wait(6000);
        await t.freeze();
        await amarrer(t, "(c.dockInfo?.along ?? 99) < 26");
        await t.around(158, 14, 62, 45);
        await t.ready();
      },
    },
    {
      name: "amarrage-hud",
      avant: "amarrage",
      do: async (t) => {
        await t.mount("dock");
        await t.pieces();
      },
    },
    {
      name: "gargantua-hud",
      do: async (t) => {
        await scene(t, "Gargantua: the Ranger by the Endurance", 9000);
        await t.freeze();
        await amarrer(t, "c.docked || __bh.fleet.links.length", 500);
        await t.craft("endurance");
        await t.freeze();
        await t.js(`(document.querySelector("[data-testid=flight-report] button")?.click(), 1)`);
        await t.step(5);
        await viser(t, "radialIn", 150, 60, 0.35, 0.25);
        await t.ready(30_000);
        await t.pieces();
      },
    },
    { name: "gargantua", avant: "gargantua-hud", nu: true, do: (t) => viser(t, "radialIn", 130, 50, -0.3, 0.1) },
    {
      name: "ordinateur-kerr",
      avant: "gargantua-hud",
      vite: true,
      do: async (t) => {
        await carte(t, true);
        await onglet(t, 0);
        await t.wait(2500);
      },
      apres: (t) => carte(t, false).then(() => undefined),
    },
    {
      name: "trou-de-ver",
      nu: true,
      do: async (t) => {
        await scene(t, "game:artemis", 3000);
        await t.craft("endurance");
        await t.js(`(__bh.game.wormhole("ours"), 1)`);
        await t.wait(2500);
        await t.freeze();
        await viser(t, "target", 130, 50, -0.35, 0.1);
        await t.ready(30_000);
      },
    },
    {
      name: "tunnel",
      avant: "trou-de-ver",
      vite: true,
      do: async (t) => {
        await t.js(`(() => { const c = __bh.camera, s = __bh.settings; c.pilot.auto = "none"; c.pilot.throttle = 0; c.tunnelEntry = "ours";
          Object.assign(s, { anchor: "wormhole", whOrbit: false, whL: -0.0001, inclination: 90, azimuth: 0, motion: "geodesic", velR: 0.01, velT: 0, velP: 0 }); c.sync(); __bh.step(0); return 1; })()`);
        await t.mount("chase");
        await carte(t, true);
        await t.wait(3000);
      },
      apres: (t) => carte(t, false).then(() => undefined),
    },
    {
      name: "missions",
      vite: true,
      do: async (t) => {
        await scene(t, "Earth: the Endurance, 800 km up");
        await roue(t, "École et défis", "Missions");
        await t.wait(1200);
      },
      apres: fermer,
    },
    {
      name: "film",
      nu: true,
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.preset("Interstellar: the Endurance before Gargantua"), 1)`);
        await t.wait(4000);
        await t.ready(40_000);
      },
    },
    {
      name: "hangar",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.menu.title("ship"), 1)`);
        await t.app.waitFor(`!!document.querySelector("[data-testid=title-vessel-endurance]")`, 10_000);
        await t.wait(1000);
        await t.app.click("[data-testid=title-vessel-endurance]");
        await t.wait(1800);
      },
    },
  ],
} satisfies ShotList;
