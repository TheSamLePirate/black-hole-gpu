// The guides' shared chapter « Autour du vol » (docs/guides/_src/commun/autour.html) and the guides' home page: their pictures
// (scripts/guide-shots.ts commun). First in orbit (the scene's own), then an F-35 over the Provence, then on foot, the title last.
import { CrewFrame } from "../../tests/e2e/lib/crew";
import type { ShotList, Tour } from "../guide-shots";

const seen = (testid: string) =>
  `(() => { const e = document.querySelector("[data-testid=${testid}]"); return !!e && !e.hidden && e.getBoundingClientRect().width > 0; })()`;

/** in cruise at a place [°, m over the ground, m/s]: frozen, the engine and the holds as a pilot leaves them */
const croisiere = async (t: Tour, o: { lat: number; lon: number; agl: number; hdg: number; v: number; date: string }) => {
  if ((await t.js<string>("__bh.fleet.active")) !== "f35") await t.craft("f35");
  await t.freeze();
  await t.js(`(() => { __bh.game.setDate("${o.date}"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", 0.25);
    __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(${o.lat}, ${o.lon}, ${o.agl}, ${o.hdg}, ${o.v}); return 1; })()`);
  await t.ready();
  await t.js(`(() => { const c = __bh.camera; c.pilot.throttle = c.pilot.engineNow = 0.55; for (let i = 0; i < 10; i++) __bh.step(1 / 30);
    c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt / 10) * 10, hdg: ${(o.hdg * Math.PI) / 180}, spd: ${o.v} }); return 1; })()`);
  await t.step(120);
  await t.ready();
  await t.look(0, 0, 60);
  await t.step(6);
};
/** off the Provence's coast, late in the afternoon */
const provence = (t: Tour) => croisiere(t, { lat: 43.16, lon: 5.45, agl: 1500, hdg: 60, v: 200, date: "2026-07-10T15:30:00Z" });

export default {
  debut: async (t) => {
    await t.set({ shipMount: "chase" });
    await t.ready(30_000);
  },
  shots: [
    {
      // the 3D map over the whole screen, from the low orbit
      name: "carte",
      vite: true,
      do: async (t) => {
        await t.app.press("KeyM");
        await t.wait(4000);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("KeyM");
        await t.wait(500);
      },
    },
    {
      name: "atlas",
      vite: true,
      do: async (t) => {
        await t.app.press("F8", "F8");
        await t.app.waitFor(seen("atlas"), 8000);
        await t.app.click("[data-testid=atlas-body-earth]");
        // (the lighthouses' marks off: their names cover the map at this scale)
        await t.app.click("[data-testid=atlas-lighthouses]");
        await t.js(
          `(() => { const i = document.querySelector("[data-testid=atlas] input"); i.value = "Mont Blanc"; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`,
        );
        await t.app.waitFor(`!!document.querySelector(".at-item")`, 8000);
        await t.app.click(".at-item");
        await t.wait(4000);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("Escape");
        await t.wait(400);
        await t.close();
      },
    },
    {
      name: "pause",
      vite: true,
      do: async (t) => {
        // (the Ranger in its orbit, a hold on: the menu offers to give the controls back)
        await t.app.press("Digit1");
        await t.wait(1500);
        await t.js(`(__bh.menu.pause(), 1)`);
        await t.app.waitFor(seen("pause"), 8000);
        await t.app.click("[data-testid=pause-group-world]");
        await t.wait(900);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("Escape");
        await t.wait(300);
        await t.app.press("Escape");
        await t.wait(500);
        await t.app.press("Backspace", "Backspace");
      },
    },
    {
      // the bar with its « Monde » menu open: the top of the screen alone
      name: "barre",
      coupe: { x: 0, y: 0, w: 1920, h: 560 },
      do: async (t) => {
        await provence(t);
        await t.app.click("[data-testid=topbar-menu-world]");
        await t.wait(500);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.click("[data-testid=topbar-menu-world]");
      },
    },
    {
      name: "reglages",
      avant: "barre",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.menu.settings("graphics"), 1)`);
        await t.wait(1500);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("Escape");
        await t.wait(500);
        await t.freeze();
      },
    },
    {
      name: "tars",
      avant: "barre",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.settings.voice = false, 1)`);
        await t.app.press("F6", "F6");
        await t.app.waitFor(seen("tars-panel"), 8000);
        for (const q of ["Où sommes-nous ?"]) {
          await t.app.click("[data-testid=tars-input]");
          await t.app.type(q);
          await t.app.press("Enter", "Enter");
          await t.wait(2500);
        }
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("Escape");
        await t.wait(400);
      },
    },
    {
      name: "scanner",
      avant: "barre",
      do: async (t) => {
        await t.js(
          `(__bh.freeze(false), window.__guideGel = false, __bh.game.flyAt(45.95, 6.72, 3600, 110, 200), __bh.settings.shipMount = "cockpit", 1)`,
        );
        await t.freeze();
        await t.step(60);
        await t.ready();
        await t.look(0, 0, 60);
        await t.js(`(__bh.scanner.hold(true, "topo"), 1)`);
        await t.wait(4000);
        await t.pieces();
      },
      apres: async (t) => {
        await t.js(`(__bh.scanner.stop(), 1)`);
      },
    },
    {
      // over the Mont Blanc's range, the evening light
      name: "photo",
      do: async (t) => {
        await croisiere(t, { lat: 45.95, lon: 6.72, agl: 2000, hdg: 110, v: 200, date: "2026-07-10T17:30:00Z" });
        await t.around(140, 6, 28, 40);
        await t.js(`(__bh.mode.set("photo"), 1)`);
        await t.wait(2500);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.press("Escape");
        await t.wait(500);
        await t.js(`(__bh.mode.set("ship"), 1)`);
      },
    },
    {
      // the tablet beside the cockpit: the console joined to the room, over the game's view
      name: "crew",
      avant: "barre",
      vite: true,
      do: async (t) => {
        await provence(t);
        await t.freeze(false);
        await t.js(`(__bh.net.setName("Sam"), 1)`);
        await t.js(`__bh.net.create("Patrouille")`);
        await t.app.waitFor(`!!__bh.net.net?.room`, 20_000);
        const code = await t.js<string>(`__bh.net.net.room.code`);
        const F = new CrewFrame(t.app, "guide-crew");
        await F.open(code, "Ana", { w: 1240, h: 800 });
        await t.app.waitFor(F.w(`!!__crew.net.room && __crew.post().phase !== null`), 30_000);
        await t.wait(6000);
        console.log(
          `    vues : ${await F.js<string>(`[...document.querySelectorAll('#views button[data-view]')].map((b) => b.dataset.view + '=' + b.textContent.trim()).join(' | ')`)}`,
        );
      },
      apres: async (t) => {
        await t.js(`(document.querySelector("#guide-crew")?.remove(), 1)`);
      },
    },
    {
      // the room's panel, its « Écrans » tab: the QR code
      name: "salle",
      avant: "crew",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.net.open(), 1)`);
        await t.app.waitFor(`!!document.querySelector("[data-testid=net-tab-screens]")`, 10_000);
        await t.app.click(`[data-testid="net-tab-screens"]`);
        await t.js(
          `(() => { const s = document.querySelector("[data-testid=net-screen-role]"); s.value = "instruments"; s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; })()`,
        );
        await t.wait(1200);
        await t.pieces();
      },
      apres: async (t) => {
        await t.js(`(__bh.net.closePanel(), 1)`);
        await t.js(`(__bh.net.leave?.(), 1)`);
        await t.wait(500);
      },
    },
    {
      name: "linux",
      avant: "barre",
      vite: true,
      do: async (t) => {
        await provence(t);
        await t.app.press("F11", "F11");
        await t.app.waitFor(`__bh.obc.status().phase === "ready"`, 90_000);
        await t.wait(1500);
        await t.js(`(__bh.obc.write("clear; uname -sr; obc-craft\\n"), 1)`);
        await t.wait(6000);
        await t.pieces();
      },
      apres: async (t) => {
        await t.js(`(__bh.obc.closeConsole(), 1)`);
      },
    },
    {
      // the Moon, where Apollo 11 set down, its morning
      name: "a-pied",
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.game.setDate("2026-10-01T10:50:00Z"), __bh.camera.character.start("mars", 18.44, 77.45), 1)`);
        await t.app.waitFor(`__bh.camera.character.active && __bh.camera.character.body === "mars"`, 30_000);
        await t.app.waitFor(`__bh.renderer.characterRenderer.model.ready`, 60_000);
        await t.step(30);
        await t.ready(60_000);
        await t.wait(4000);
        await t.pieces();
      },
    },
    {
      name: "titre",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.menu.title(), 1)`);
        await t.app.waitFor(`!!document.querySelector("[data-testid=title-mode-ship]")`, 10_000);
        await t.wait(2500);
        await t.pieces();
      },
    },
  ],
} satisfies ShotList;
