// The F-35's guide: its pictures (scripts/guide-shots.ts f35).
import type { ShotList, Tour } from "../guide-shots";

/** in cruise over the Provence, frozen, the holds on */
const croisiere = async (t: Tour) => {
  await t.freeze();
  await t.js(`(() => { const c = __bh.camera; __bh.game.setDate("2026-07-10T09:30:00Z"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", 0.25);
    __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(43.35, 5.6, 2600, 60, 200);
    if (c.jetModes.alt === null) c.jetToggle("ap"); if (c.jetModes.spd === null) c.jetToggle("athr"); return 1; })()`);
  await t.step(90);
  await t.ready();
  await t.step(10);
};

export default {
  debut: async (t) => {
    await t.craft("f35");
  },
  shots: [
    {
      name: "hud-croisiere",
      do: async (t) => {
        await croisiere(t);
        await t.look(0, 0, 60);
        await t.step(4);
        await t.pieces();
      },
    },
    { name: "cockpit", avant: "hud-croisiere", nu: true, do: (t) => t.look(0, -18, 75) },
    { name: "pcd", avant: "hud-croisiere", nu: true, do: (t) => t.look(0, -38, 45) },
    { name: "dehors", avant: "hud-croisiere", nu: true, do: (t) => t.around(150, 8, 26, 40) },
    {
      name: "roue",
      avant: "hud-croisiere",
      vite: true,
      do: async (t) => (await t.look(0, 0, 60), await t.wheel()),
      apres: (t) => t.close(),
    },
  ],
} satisfies ShotList;
