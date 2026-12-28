import { test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
// probe — the air over the ground from high up: the aerial table (32 slices) against each pixel's own march, the same held image. Seen at 45 km at
// dawn (the Shuttle's climb, 27 Dec 2026): blue rings on the sea, one a slice. For each place: both pictures, their mean and worst difference
// (of 255), the rings' depth down the image's middle column. AR_AT=lat,lon,alt km,date|… overrides the places.
// Duration: at most 10 min — a budget, never timed.
const OUT = "remote-results/air-rings";
const PLACES = (
  process.env.AR_AT ?? "28.9,-79.4,45,2026-06-21T10:35:00Z|28.9,-79.4,12,2026-06-21T14:00:00Z|45.9,6.8,5,2026-07-10T10:00:00Z"
)
  .split("|")
  .map((x) => x.split(","));
test.skipIf(!E2E)(
  "the air's table against its march",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:interstellar", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false, ship: false }), 1)`);
    await app.js(`(__bh.game.set("earthClouds", 0), 1)`);
    for (const [k, [lat, lon, alt, date]] of PLACES.entries()) {
      await app.js(`(__bh.game.flyAt(${lat}, ${lon}, ${Number(alt) * 1000}, 60, 200), 1)`);
      await app.js(`(__bh.game.setDate(${JSON.stringify(date)}), __bh.settings.animate = false, __bh.refresh(), 1)`);
      await app.settled(120_000);
      await app.js(
        `(__bh.camera.pilot.look && 0, __bh.settings.shipLookPitch = Number(${process.env.AR_PITCH ?? -25}), __bh.refresh(), 1)`,
      );
      for (const on of [true, false]) {
        await app.js(`(__bh.renderer.aerialTable = ${on}, __bh.refresh(), 1)`);
        await Bun.sleep(3500);
        await app.shot(`${OUT}/${k}-${on ? "table" : "march"}.png`);
      }
      await app.js(`(__bh.renderer.aerialTable = true, 1)`);
    }
    app.close();
    stopServer();
  },
  500_000,
);
