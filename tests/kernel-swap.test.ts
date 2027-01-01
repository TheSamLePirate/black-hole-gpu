import { expect, test } from "bun:test";
import { PROFILES, profileConstants, tracerSource } from "../scripts/lib/kernel-profiles";
import { WgslSpecialiser } from "../src/system/wgsl-specialise";
import { REST, withoutShoreBehind, withShoreBehindEverywhere } from "./e2e/lib/kernel-swap";

// The probe's pause. A pass teaches that no callback runs while it lasts, those asked before it included, and that each runs once after it.
test("no image while the page rests", () => {
  let due: ((t: number) => void)[] = [];
  const page = { requestAnimationFrame: (f: (t: number) => void) => due.push(f) } as unknown as {
    requestAnimationFrame: (f: () => void) => number;
    __rest: (on: boolean) => number;
  };
  new Function("globalThis", REST)(page);
  const image = () => {
    const now = due;
    due = [];
    for (const f of now) f(0);
  };
  let ran = 0;
  const loop = () => {
    ran++;
    page.requestAnimationFrame(loop);
  };
  page.requestAnimationFrame(loop);
  image();
  image();
  expect(ran).toBe(2);
  page.__rest(true);
  for (let i = 0; i < 5; i++) image();
  expect(ran).toBe(2);
  expect(due.length).toBe(0);
  page.__rest(false);
  image();
  image();
  expect(ran).toBe(4);
  expect(due.length).toBe(1);
});

// The cost probe's other kernel (tests/e2e/lib/kernel-swap.ts). A pass teaches that the rule goes out of the three kernels as the page compiles
// them, whole braces and nothing else of the entry; a kernel that has none is refused, never measured as « old ».
test("the rule out of the ground's kernels", () => {
  const s = new WgslSpecialiser(tracerSource()),
    p = PROFILES.find((x) => x.id === "earth-raster")!;
  for (const entry of ["shadeLite", "shadeLiteBare", "shadeLiteUnder"] as const) {
    const code = s.specialise(profileConstants(p, entry), "shadeLite"),
      old = withoutShoreBehind(code);
    expect(old.length).toBeLessThan(code.length);
    expect(code.length - old.length, entry).toBeLessThan(900);
    expect(old.split("shoreBehind(").length, entry).toBe(code.split("shoreBehind(").length - (entry === "shadeLiteUnder" ? 0 : 1));
    expect(old.split("{").length).toBe(old.split("}").length);
    expect(() => withoutShoreBehind(old)).toThrow("not in this kernel");
    // (the witness: one walk more, outside the rule; the near sea's own kernel has none)
    const more = withShoreBehindEverywhere(code);
    expect(more.split("shoreBehind(").length, entry).toBe(code.split("shoreBehind(").length + (entry === "shadeLiteUnder" ? 0 : 1));
    expect(more.split("{").length).toBe(more.split("}").length);
  }
});
