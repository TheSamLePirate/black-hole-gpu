import { expect, test } from "bun:test";

// The flight computer asks of the game only what a screen of it uses: each function of its host (src/ui/fc/computer.ts FcHost) is called by
// one of its pages. A function nobody calls is a thing the game can do that no player can reach — the Crew engine's transfers were planned by
// `kerrPlan`, no page called it, and the wheel's « Transfer » answered « nothing planned » for ever (29 Dec 2026).

const unused = (src: string) => {
  const from = src.indexOf("export interface FcHost {");
  const body = src.slice(from, src.indexOf("\n}\n", from));
  const names = [...body.matchAll(/^ {2}(\w+)\??\(/gm)].map((m) => m[1]!);
  return { names, unused: names.filter((n) => !src.includes(`host.${n}(`) && !src.includes(`host.${n}?.(`)) };
};

test("every function the flight computer asks for has its place on a page", async () => {
  const src = await Bun.file(`${import.meta.dir}/../src/ui/fc/computer.ts`).text();
  const u = unused(src);
  expect(u.names.length).toBeGreaterThan(20);
  expect(u.names).toContain("kerrPlan");
  expect(u.unused).toEqual([]);
  // (the witness: the page's call taken away)
  expect(unused(src.replaceAll("host.kerrPlan(", "host.other(")).unused).toEqual(["kerrPlan"]);
});
