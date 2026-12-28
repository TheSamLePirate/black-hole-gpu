import { expect, test } from "bun:test";

// (its own file: a guard of every push — scripts/push-tests.ts; the site waited for it, 28 Dec 2026)
/** The lines that ask for the H145 by its name with no word of the EC130 near: what the second helicopter would silently go without (27 Dec
 *  2026: its rotor stood still in the picture, its sling and its searchlight were not drawn, the renderer asking for "h145" alone). */
const onlyH145 = (src: string) =>
  src
    .split("\n")
    .map((l, k, all) => ({ l, near: all.slice(Math.max(k - 1, 0), k + 3).join(" ") }))
    .filter(({ l, near }) => /[!=]== "h145"/.test(l) && !/ec130/.test(near))
    .map(({ l }) => l.trim());
test("nothing in the game asks for the H145 alone", async () => {
  const out: string[] = [];
  for await (const f of new Bun.Glob("src/**/*.ts").scan(".")) out.push(...onlyH145(await Bun.file(f).text()).map((l) => `${f}: ${l}`));
  expect(out).toEqual([]);
  // (its witness: the line that was there)
  expect(onlyH145('heli: s.vessel === "h145" ? this.heliPose : null,')).toHaveLength(1);
});
