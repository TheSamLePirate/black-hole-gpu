import { expect, test } from "bun:test";
import { ImagePaced } from "../src/ui/image-paced";

const fake = () => ({
  paused: 0,
  cancelled: 0,
  at: [] as number[],
  pause() {
    this.paused++;
  },
  cancel() {
    this.cancelled++;
  },
  get currentTime() {
    return this.at.at(-1) ?? null;
  },
  set currentTime(t) {
    this.at.push(Number(t));
  },
});

test("a flash moves only on the turns that drew an image, from its brightest, then ends", () => {
  const P = new ImagePaced(),
    a = fake();
  P.step(990, true);
  P.flash(a as never, 160);
  expect(a.paused).toBe(1);
  // (the screen at 120 Hz, an image every third refresh)
  for (let i = 0; i < 30; i++) P.step(1000 + i * 8, i % 3 === 0);
  expect(a.at).toEqual([0, 24, 48, 72, 96, 120, 144]);
  expect(a.cancelled).toBe(1);
});

test("a new flash ends the one before it", () => {
  const P = new ImagePaced(),
    a = fake(),
    b = fake();
  P.flash(a as never, 160);
  P.step(0, true);
  P.flash(b as never, 160);
  P.step(20, true);
  expect([a.cancelled, b.cancelled]).toEqual([1, 0]);
  expect(b.at).toEqual([0]);
});

test("the dots' clock follows the images, within its period; with none drawn, a step every 100 ms", () => {
  const P = new ImagePaced(),
    seen: number[] = [];
  P.pulse = (ms) => seen.push(ms);
  P.step(1190, true);
  P.step(1198, false);
  P.step(1210, true);
  expect(seen).toEqual([1190, 10]);
  seen.length = 0;
  for (let t = 1218; t <= 2210; t += 8) P.step(t, false);
  expect(seen.length).toBeGreaterThanOrEqual(8);
  expect(seen.length).toBeLessThanOrEqual(10);
  P.pulse = null;
  P.step(5000, true);
});

test("neither light runs by itself over the view: the dots held in the style sheet, the light's flash given to the images", async () => {
  const css = await Bun.file(`${import.meta.dir}/../src/style.css`).text();
  const dots = css.match(/\.data-meter > span::after \{[^}]*\}/)![0];
  expect(dots).toContain("infinite paused");
  expect(dots).toContain("animation-delay: var(--pulse-at");
  expect(css).toContain(`animation: data-pulse ${ImagePaced.PULSE_MS / 1000}s`);
  const light = await Bun.file(`${import.meta.dir}/../src/ui/net-light.ts`).text();
  expect(light.match(/\.animate\(/g)!.length).toBe(1);
  expect(light).toContain("imagePaced.flash(");
});
