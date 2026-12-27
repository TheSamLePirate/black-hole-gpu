import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

/** macOS's Metal shader cache of Chrome's GPU process (per user, kept across Chrome profiles), emptied: a truly cold start. Only on the lab's
 *  mini, nothing else of Chrome running (tests/e2e/probes/kernel-compile.e2e.test.ts, KC_COLD). */
export function emptyMetalCache() {
  const base = Bun.spawnSync(["getconf", "DARWIN_USER_CACHE_DIR"]).stdout.toString().trim();
  for (const app of ["com.google.Chrome.helper", "com.google.Chrome"])
    for (const sub of ["com.apple.metal", "com.apple.metalfe"]) {
      const dir = join(base, app, sub);
      try {
        for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
      } catch {
        /* (none yet) */
      }
    }
}
