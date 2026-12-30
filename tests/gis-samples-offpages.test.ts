// (20 Dec 2026, Sam — the GitHub Pages site past its 900 MB guard) The GIS monuments' KMZ left out of the Pages site
// (.github/workflows/pages.yml, "Assemble the site") and fetched from the game's server when the page's origin has none:
// src/gis/samples.ts sampleBytes. The server serves it to other origins (deploy/nginx.conf) and its image takes it back from
// main's build (the server job).
import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { GIS_SAMPLES, type GisSample, SAMPLES_SERVER, sampleBytes } from "../src/gis/samples";

const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

/** the fetches asked, each answered by `answer` */
function mockFetch(answer: (url: string) => number) {
  const asked: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    asked.push(url);
    const status = answer(url);
    return new Response(status === 200 ? new Uint8Array([1, 2, 3]) : null, { status });
  }) as typeof fetch;
  return asked;
}

const monuments = GIS_SAMPLES.find((s) => s.id === "world-monuments")!;
const sample = (over: Partial<GisSample>): GisSample => ({ ...monuments, url: "./world-monuments-abcd1234.kmz", ...over });

test("a sample left out of the Pages site: on its origin's 404, the server's copy by the same hashed name", async () => {
  const asked = mockFetch((u) => (u.startsWith(SAMPLES_SERVER) ? 200 : 404));
  const b = await sampleBytes(sample({}));
  expect(b.byteLength).toBe(3);
  expect(asked).toEqual(["./world-monuments-abcd1234.kmz", `${SAMPLES_SERVER}world-monuments-abcd1234.kmz`]);
});

test("its own copy first where there is one (the server, the dev server): no second fetch", async () => {
  const asked = mockFetch(() => 200);
  await sampleBytes(sample({}));
  expect(asked).toEqual(["./world-monuments-abcd1234.kmz"]);
});

test("the negative witness: a sample kept in the site is never asked of the server, its 404 an error", async () => {
  const asked = mockFetch((u) => (u.startsWith(SAMPLES_SERVER) ? 200 : 404));
  await expect(sampleBytes(sample({ offPages: undefined }))).rejects.toThrow("HTTP 404");
  expect(asked).toEqual(["./world-monuments-abcd1234.kmz"]);
});

/** the KMZ the site's assembly removes, and those the server's image takes back [ids], in name order */
const removed = (yml: string) =>
  [...yml.matchAll(/^ *rm -f .*$/gm)].flatMap((l) => [...l[0].matchAll(/_site\/([\w-]+)-\*\.kmz/g)].map((m) => m[1]!)).sort();
const taken = (yml: string) =>
  [...yml.matchAll(/^ *tar -xf site-main\/site-main\.tar -C _site --wildcards '\.\/([\w-]+)-\*\.kmz'$/gm)].map((m) => m[1]!).sort();

test("the samples marked so are those the site's assembly removes and the server's image takes back; nginx serves them", () => {
  const off = GIS_SAMPLES.filter((s) => s.offPages).map((s) => s.id);
  expect(off).toEqual(["world-monuments", "perseverance-ingenuity"]);
  const yml = readFileSync(`${import.meta.dir}/../.github/workflows/pages.yml`, "utf8");
  expect(removed(yml)).toEqual([...off].sort());
  expect(taken(yml)).toEqual([...off].sort());
  // (one removed and not taken back would be gone from both sites: seen)
  expect(taken(yml.replace("--wildcards './perseverance-ingenuity-*.kmz'", ""))).not.toContain("perseverance-ingenuity");
  const nginx = readFileSync(`${import.meta.dir}/../deploy/nginx.conf`, "utf8");
  const kmz = nginx.indexOf('location ~ "-[a-z0-9]{8}\\.kmz$"'),
    hashed = nginx.indexOf('location ~ "-[a-z0-9]{8}\\.[a-z0-9]+$"');
  expect(kmz).toBeGreaterThan(0);
  expect(kmz).toBeLessThan(hashed);
  expect(nginx.slice(kmz, hashed)).toContain('Access-Control-Allow-Origin "*"');
});
