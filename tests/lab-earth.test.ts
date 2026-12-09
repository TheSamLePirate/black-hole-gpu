import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keyFiles } from "./e2e/lib/earth-cache";

// The lab's Earth data served to the iPad (server/lab-earth.ts): a kept tile from the folder, a non-tile refused, off without
// KERR_LAB_EARTH. The module reads its folder at load: loaded here after the variable is set.
const dir = mkdtempSync(join(tmpdir(), "lab-earth-"));
const TILE = "https://tiles.openfreemap.org/planet/20251201_001001_pt/10/531/373.pbf";
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("the lab's Earth data for a device without DevTools", () => {
  test("a kept tile served from the disk; a non-tile refused", async () => {
    const f = keyFiles(dir, TILE, null);
    await Bun.write(f.bin, Bun.gzipSync(new TextEncoder().encode("tile-bytes")));
    await Bun.write(
      f.meta,
      JSON.stringify({
        status: 200,
        type: "application/x-protobuf",
        url: TILE,
        range: null,
        contentRange: null,
        at: new Date().toISOString(),
        bytes: 10,
      }),
    );
    process.env.KERR_LAB_EARTH = dir;
    const lab = await import("../server/lab-earth");
    expect((await lab.labEarthStatus().json()).on).toBe(true);
    const res = await lab.labEarth(new Request(`http://lab/lab/earth?u=${encodeURIComponent(TILE)}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-kerr-lab")).toBe("disk");
    expect(await res.text()).toBe("tile-bytes");
    // (live data — the weather — is never a kept tile)
    const live = await lab.labEarth(
      new Request(`http://lab/lab/earth?u=${encodeURIComponent("https://api.open-meteo.com/v1/forecast?x=1")}`),
    );
    expect(live.status).toBe(400);
  });
});
