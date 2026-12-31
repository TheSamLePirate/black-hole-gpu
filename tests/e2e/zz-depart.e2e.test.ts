import { afterAll, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// (a throwaway, never committed: the saves of the light departures — « f35 »: on Edwards' runway; « space »: the Ranger far from everything)
const DIR = process.env.DEPART_DIR!;
afterAll(stopServer);
const STATE = `(() => { const r = __bh.renderer, s = __bh.game.status(); return { key: r.featureKey, vessel: __bh.settings.vessel, piloting: __bh.camera.piloting,
  list: r.compileReport().compiles.map((x) => x.pipeline + ":" + x.key + ":" + x.seconds.toFixed(1)), alt: __bh.camera.geoNow()?.alt ?? null, landed: !!__bh.camera.ourLanded }; })()`;

test.skipIf(!E2E || process.env.MAKE !== "1")("the saves made", async () => {
  const saves: Record<string, string> = {};
  const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false, telemetry: false });
  const link = async (name: string) => (saves[name] = (await app.js<string>(`__bh.game.shareLink()`)).split("#")[1]!);
  console.log("artemis", JSON.stringify(await app.js(STATE)));
  await app.js(`(() => { __bh.game.orbit("earth", { altKm: 150000, inc: 20 }); return 1; })()`);
  await app.settled();
  console.log("space", JSON.stringify(await app.js(STATE)));
  await app.shot(`${DIR}/space.png`);
  await link("space");
  await app.js(`(() => { __bh.settings.vessel = "f35"; return 1; })()`);
  await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  await app.js(`(() => { __bh.game.lineUp("Edwards"); return 1; })()`);
  await app.settled();
  console.log("f35", JSON.stringify(await app.js(STATE)));
  await app.shot(`${DIR}/f35.png`);
  await link("f35");
  writeFileSync(`${DIR}/saves.json`, JSON.stringify(saves));
  app.close();
  expect(existsSync(`${DIR}/saves.json`)).toBe(true);
}, 280_000);

// (each save opened as a page's own start: the craft in hand, no orbit kernel compiled)
for (const name of ["space", "f35"])
  test.skipIf(!E2E || process.env.MAKE !== "1")(`a page opened on « ${name} »`, async () => {
    const hash = JSON.parse(readFileSync(`${DIR}/saves.json`, "utf8"))[name];
    const app = await App.boot({ width: 1280, height: 800, hash, tiles: false, telemetry: false });
    const s = await app.js<{ piloting: boolean; vessel: string }>(STATE);
    console.log(name, JSON.stringify(s));
    await app.shot(`${DIR}/open-${name}.png`);
    app.close();
    expect(s.piloting).toBe(true);
  }, 200_000);
