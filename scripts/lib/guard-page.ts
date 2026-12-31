// The page's code of scripts/lib/loop-guard.js with a run's options in it: scripts/orbit-cdp.ts and scripts/bench-cdp.ts.
import { existsSync } from "node:fs";

/** `value`, `has`: the command line's options read by the script; put into the page before the game's own code */
export async function guardPage(value: (k: string, d: string) => string, has: (k: string) => boolean): Promise<string> {
  // (away from the repository, the page's code beside the script)
  const file = [`${import.meta.dir}/loop-guard.js`, `${import.meta.dir}/lib/loop-guard.js`].find((f) => existsSync(f))!;
  const list = (k: string) => JSON.stringify(value(k, "").split(",").filter(Boolean));
  return (await Bun.file(file).text())
    .replace("__ONLY__", JSON.stringify(value("only", "trace main")))
    .replace("const STUB = __STUB__", `const STUB = ${list("stub")}`)
    .replace("const NUMBERS = __NUMBERS__", `const NUMBERS = ${list("numbers")}`)
    .replace("const NO_BARRIER = __NO_BARRIER__", `const NO_BARRIER = ${has("no-barriers")}`)
    .replace("__LIMIT__", value("limit", "2000000"))
    .replace("__SWITCHES__", String(has("switches")))
    .replace("__SHOW_CUTS__", String(has("show-cuts")))
    .replace("__CUT__", list("cut"))
    .replace("__GUARD_IN__", value("guard-in", "null"))
    .replace("__FIX__", String(has("fix")))
    .replace("__GUARD__", String(has("guard")))
    .replace("__WITNESS__", String(has("witness")));
}
