// (27 Dec 2026 — the GitHub Pages site past its 900 MB guard with the Space Shuttle) Debian's image left out of the Pages site
// (.github/workflows/pages.yml, "Assemble the site") and read from the game's server when the page's site has none.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SAMPLES_SERVER } from "../src/gis/samples";
import { distroUrl, sameRelease } from "../src/obc/distro-url";
import { distroSize, UNKERNEL_RELEASE } from "../src/obc/release";

const BASE = "https://pages.example/game/";
const V = `?v=${UNKERNEL_RELEASE}`;
/** `far`: the size of the image the game's server has [bytes] */
const answering = (status: number | null, far: number | null = distroSize("debian")) => {
  const asked: string[] = [];
  const ask = (async (u: string | URL | Request, o?: RequestInit) => {
    asked.push(`${o?.method} ${u}`);
    if (status === null) throw new TypeError("offline");
    if (String(u).startsWith(SAMPLES_SERVER)) return new Response(null, far === null ? {} : { headers: { "content-length": `${far}` } });
    return new Response(null, { status });
  }) as typeof fetch;
  return { asked, ask };
};

test("Debian: the site's own image where there is one, the game's server on a 404", async () => {
  const here = answering(200);
  expect(await distroUrl("debian", BASE, here.ask)).toBe(`${BASE}obc/debian.erofs${V}`);
  expect(here.asked).toEqual([`HEAD ${BASE}obc/debian.erofs${V}`]);
  expect(await distroUrl("debian", BASE, answering(404).ask)).toBe(`${SAMPLES_SERVER}obc/debian.erofs${V}`);
});

test("the server still at another release: refused in clear, never started under this kernel; a size it does not say is let through", async () => {
  await expect(distroUrl("debian", BASE, answering(404, 72_593_408).ask)).rejects.toThrow("another release");
  expect(await distroUrl("debian", BASE, answering(404, null).ask)).toBe(`${SAMPLES_SERVER}obc/debian.erofs${V}`);
});

test("the negative witnesses: offline or a server's error stays on the site's own; Alpine never asked elsewhere", async () => {
  expect(await distroUrl("debian", BASE, answering(null).ask)).toBe(`${BASE}obc/debian.erofs${V}`);
  expect(await distroUrl("debian", BASE, answering(503).ask)).toBe(`${BASE}obc/debian.erofs${V}`);
  const a = answering(404);
  expect(await distroUrl("alpine", BASE, a.ask)).toBe(`${BASE}obc/alpine.erofs${V}`);
  expect(a.asked).toEqual([]);
});

test("the site's assembly removes it, the server's image takes it back, nginx serves its ranges to other origins", () => {
  const read = (f: string) => readFileSync(`${import.meta.dir}/../${f}`, "utf8");
  const yml = read(".github/workflows/pages.yml");
  expect(yml).toContain("rm -f _site/obc/debian.erofs");
  expect(yml).toContain("tar -xf site-main/site-main.tar -C _site ./obc/debian.erofs");
  const nginx = read("deploy/nginx.conf");
  const at = nginx.indexOf('location ~ "^/obc/[a-z]+\\.erofs$" {');
  expect(at).toBeGreaterThan(0);
  const block = nginx.slice(at, nginx.indexOf("}", at));
  expect(block).toContain('Access-Control-Allow-Origin "*"');
  // (its reader needs the ranges' total: unkernel HttpBase, « server does not support Range requests » without it)
  expect(block).toContain('Access-Control-Expose-Headers "Content-Range');
  expect(block).toContain("gzip off;");
});

test("a page left open while the site took another release: seen; offline or unsaid, taken as ours", async () => {
  const site = (r: Response | null) =>
    (async () => {
      if (!r) throw new TypeError("offline");
      return r;
    }) as unknown as typeof fetch;
  const index = readFileSync("assets/obc/distros.json", "utf8");
  expect(await sameRelease(BASE, site(new Response(index)))).toBe(true);
  const next = index.replace(/"sha256": "[0-9a-f]{8}/, '"sha256": "00000000');
  expect(await sameRelease(BASE, site(new Response(next)))).toBe(false);
  for (const r of [null, new Response("no", { status: 404 }), new Response("{}"), new Response("<html>")])
    expect(await sameRelease(BASE, site(r))).toBe(true);
});
