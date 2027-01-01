import { expect, test } from "bun:test";
import { PROFILES, profileConstants, tracerSource } from "../scripts/lib/kernel-profiles";
import { WgslSpecialiser } from "../src/system/wgsl-specialise";
import { withoutShoreBehind } from "./e2e/lib/kernel-swap";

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
  }
});
