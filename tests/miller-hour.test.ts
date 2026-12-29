import { expect, test } from "bun:test";
import { cameraFrame, setHolePose } from "../src/camera";
import { CameraController } from "../src/controls";
import { theirGroundPose } from "../src/game/place";
import { defaultSettings, presets } from "../src/settings";
import { body, GARGANTUA_SYSTEM } from "../src/system/bodies";
import { circularOrbit } from "../src/system/kerr-orbits";
import { setSceneTime } from "../src/wormhole";

// An hour on Miller (Sam, 29 Dec 2026): « one hour is seven years » is the film's line, told as the film's; beside it the game's own
// figure, read from the game's physics — its hole's spin, Miller's orbit, the clock the HUD shows a craft standing there.

/** hours far away for one there: on Miller's orbit, and by the HUD's own clock for a craft set down on its sea */
function hour() {
  const o = body(GARGANTUA_SYSTEM, "miller")!.orbit as { r: number };
  setSceneTime(0);
  const s = { ...defaultSettings(), ...presets["game:interstellar"]! };
  const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
  const p = theirGroundPose("miller", 0, 0, 0, s.spin, s.massSolar);
  setHolePose(s, p.X, p.fwd, p.up, p.vel);
  s.motion = "geodesic";
  c.sync();
  const cam = cameraFrame(s);
  return { orbit: circularOrbit(o.r, GARGANTUA_SYSTEM.spin).ut, ground: cam.gamma / cam.zamo.alpha, spin: s.spin };
}
const asked = hour();

test("an hour on Miller is 1 h 11 far away: its orbit's clock, and the HUD's for a craft set down there", () => {
  console.log(`  orbit: ${(60 * asked.orbit).toFixed(1)} min · set down: ${(60 * asked.ground).toFixed(1)} min`);
  expect(Math.round(60 * asked.orbit)).toBe(71);
  expect(Math.round(60 * asked.ground)).toBe(71);
});

test("every text that tells the film's seven years tells the game's 1 h 11 beside it", async () => {
  const files = [
    ...["src/game/spacecourse.ts", "src/game/spacemissions.ts", "src/i18n/fr-spacemissions.ts", "src/i18n/fr-spaceschool.ts"],
    ...["docs/VOL-VAISSEAUX.md", "docs/apprendre-vaisseaux.html", "docs/spatial/fr/relativity.md", "docs/spatial/en/relativity.md"],
  ];
  const bad = (text: string) =>
    [...text.matchAll(/seven years on Earth|sept ans sur Terre/g)]
      .map((m) => text.slice(Math.max(0, m.index - 260), m.index + 330))
      .filter((s) => !/film/.test(s) || !/1 h 11/.test(s));
  for (const f of files) {
    const text = await Bun.file(`${import.meta.dir}/../${f}`).text();
    expect(text).toMatch(/seven years on Earth|sept ans sur Terre/);
    expect({ f, bad: bad(text) }).toEqual({ f, bad: [] });
  }
  // (the witness: the old line)
  expect(bad("Near Miller an hour here is seven years on Earth. Every burn there is paid in years.")).toHaveLength(1);
});
