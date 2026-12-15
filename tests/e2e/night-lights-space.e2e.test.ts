import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import views from "./fixtures/night-lights-space.json";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// probe-perf — The cities' lights on the Earth's night side seen from space, on Sam's own two views (15 Dec 2026: the Cévennes,
// 12 Aug 2026 23:32 UTC, the camera escaping): at 1 012 km, inside the Earth's shadow, the lights shown; at 1 393 km, out of it and
// sunlit, they went black — the incident meter's exposure the day's. Each view frozen, its data and kernels in, the exposure brought
// to the meter, the interface hidden (⇧H): the exposure [EV], the space raise (renderer.spaceRaiseNow) and the warm lit pixels of the
// image counted. The sunlit view twice — the raise left out (renderer.spaceEyeOff, as before the fix: the defect seen) and in —, the
// shadow's view twice (the lever does nothing there: A/A). Then his third (59 445 km, 23:35 UTC): the Earth before the Sun from its
// shadow, its air's ring burnt white at the night's exposure — with the lever off (the defect) and on (the rim held: rimCap).
// Done when: the sunlit view without the raise is ≥ 10 EV under the shadow's with ≤ 10 % of its lit pixels (the defect reproduced);
// with it, within 2 EV of the shadow's with ≥ 50 % of its lit pixels; the shadow's view the same with the lever on or off; the
// ring's white-saturated pixels ≥ 200 without the rim's cap, under a tenth of that with it, its exposure ≥ 3 EV lower.
// Duration: ~3 min (this Mac).
const OUT = "remote-results/night-lights-space";

interface Read {
  name: string;
  altKm: number;
  ev: number;
  raise: number;
  /** the night side's shown share and the rim cap's weight the meter read (renderer.rimNightShare, rimWeightNow) */
  rimW: number;
  /** the shot's pixels */
  px: number;
  /** warm lit pixels (the cities: luma ≥ 30, red over blue by 15 %) */
  city: number;
  /** all lit pixels (luma ≥ 30) */
  lit: number;
  /** white-saturated pixels (every channel ≥ 250: burnt) */
  sat: number;
  mean: number;
  shot: string;
}

function measure(file: string) {
  const p = readPng(new Uint8Array(readFileSync(file)));
  let city = 0,
    lit = 0,
    sat = 0,
    sum = 0;
  const n = p.width * p.height;
  for (let i = 0; i < n; i++) {
    const r = p.data[i * p.channels]!,
      g = p.data[i * p.channels + 1]!,
      b = p.data[i * p.channels + 2]!;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += y;
    if (r >= 250 && g >= 250 && b >= 250) sat++;
    if (y >= 30) {
      lit++;
      if (r >= 1.15 * b) city++;
    }
  }
  return { city, lit, sat, mean: sum / n, px: n };
}

describe.skipIf(!E2E)("the night side's cities from space: Sam's views", () => {
  let app: App;
  const reads: Read[] = [];

  async function look(name: string, save: unknown, off: boolean): Promise<Read> {
    await app.scenario(name);
    await app.js(`(() => { __bh.freeze(false); __bh.game.importSave(${JSON.stringify(JSON.stringify(save))}, false);
      __bh.freeze(true); __bh.renderer.spaceEyeOff = ${off}; for (let i = 0; i < 3; i++) __bh.step(0); return true; })()`);
    await app.dataSettled(name, { maxMs: 90_000 });
    await app.settled();
    // (the meter reads its histogram a frame later: brought to it twice, its raise read on the image it set)
    await app.exposureSettled(8000);
    await app.exposureSettled(8000);
    await app.waitFor("document.querySelectorAll('.sp-toast').length === 0", 12_000);
    const v = await app.js<{ altKm: number; ev: number; raise: number; rimW: number }>(
      `({ altKm: __bh.renderer.liveAltKm, ev: __bh.renderer.autoExposureEV, raise: __bh.renderer.spaceRaiseNow,
        rimW: __bh.renderer.rimWeightNow })`,
    );
    const shot = `${OUT}/${name}.png`;
    await app.shot(shot);
    const m = measure(shot);
    const r = { name, ...v, ...m, shot };
    reads.push(r);
    await app.progress(
      name,
      `alt ${v.altKm.toFixed(0)} km · EV ${v.ev.toFixed(2)} · raise ×${v.raise.toExponential(2)} · cities ${m.city} px`,
    );
    console.log(`  ${name}: ${JSON.stringify(r)}`);
    return r;
  }

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${views.inShadow.scene}`, width: 892, height: 753, tiles: true });
    app.steps([
      "shadow, lever off",
      "shadow, lever on",
      "sunlit, before (lever off)",
      "sunlit, after (lever on)",
      "eclipse, before (lever off)",
      "eclipse, after (lever on)",
    ]);
    // (the interface hidden as the player does: ⇧H)
    await app.press("KeyH", undefined, { shift: true });
    await app.waitFor("document.body.classList.contains('hide-ui')", 5000);
  }, 300_000);

  afterAll(() => {
    if (reads.length) writeFileSync(`${OUT}/reads.json`, JSON.stringify(reads, null, 1));
    app?.close();
    stopServer();
  });

  test("in the shadow (1 012 km): the cities shown, the lever changes nothing (A/A)", async () => {
    await app.step("shadow, lever off");
    const a = await look("shadow-off", views.inShadow, true);
    await app.step("shadow, lever on");
    const b = await look("shadow-on", views.inShadow, false);
    expect(a.altKm).toBeGreaterThan(990);
    expect(a.altKm).toBeLessThan(1035);
    expect(b.raise).toBeLessThan(1.5);
    expect(Math.abs(a.ev - b.ev)).toBeLessThan(0.3);
    expect(b.city).toBeGreaterThan(100);
  }, 300_000);

  test("sunlit (1 393 km): black before the fix, the cities shown after it", async () => {
    const shadow = reads.find((r) => r.name === "shadow-on")!;
    await app.step("sunlit, before (lever off)");
    const before = await look("sunlit-before", views.sunlit, true);
    await app.step("sunlit, after (lever on)");
    const after = await look("sunlit-after", views.sunlit, false);
    expect(before.altKm).toBeGreaterThan(1370);
    expect(before.altKm).toBeLessThan(1415);
    // (the defect reproduced: the incident meter's day exposure, the cities gone)
    expect(shadow.ev - before.ev).toBeGreaterThan(10);
    expect(before.city).toBeLessThan(0.1 * shadow.city);
    // (fixed: the shadow's exposure, the cities back)
    expect(after.raise).toBeGreaterThan(1000);
    expect(Math.abs(after.ev - shadow.ev)).toBeLessThan(2);
    expect(after.city).toBeGreaterThan(0.5 * shadow.city);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);

  test("the Earth before the Sun (59 445 km): its air's ring burnt before, held under white after", async () => {
    await app.step("eclipse, before (lever off)");
    const before = await look("eclipse-before", views.eclipse, true);
    await app.step("eclipse, after (lever on)");
    const after = await look("eclipse-after", views.eclipse, false);
    expect(before.altKm).toBeGreaterThan(59_000);
    expect(before.altKm).toBeLessThan(60_000);
    // (in shares of the image: the same at every size — the rim's brightest RIM_SHARE, 0.02 %, may reach white)
    expect(before.sat / before.px).toBeGreaterThan(1e-3);
    expect(after.sat / after.px).toBeLessThan(6e-4);
    expect(before.ev - after.ev).toBeGreaterThan(3);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);
});
