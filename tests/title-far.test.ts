import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { SAMPLES_SERVER } from "../src/gis/samples";
import { AIRPORTS } from "../src/ui/title/activities";
import { TURNTABLES } from "../src/ui/title/art";
import { farUrl, sourcesOf } from "../src/ui/title/far";
import { AIRPORT_ART, planeArt } from "../src/ui/title/key-art";
import { challengeItems, combatItems, lessonItems } from "../src/ui/title/plane";
import { STAGE_ART } from "../src/ui/title/stage-art";

// The title's films and large pictures left out of the GitHub Pages site and asked of the game's server there (src/ui/title/far.ts):
// when they are, when they never are; the site's assembly, the server's image and nginx agreeing; every entry with its picture.

const PAGES = "https://thesamlepirate.github.io/black-hole-gpu/";

test("on GitHub Pages: the server's copy, by the same hashed name", () => {
  expect(farUrl("./far-at-alps-abcd1234.webp", PAGES, true)).toBe(`${SAMPLES_SERVER}far-at-alps-abcd1234.webp`);
  expect(farUrl("../far-turn-ranger-abcd1234.mp4", `${PAGES}test/`, true)).toBe(`${SAMPLES_SERVER}far-turn-ranger-abcd1234.mp4`);
});

test("the order: the server first on GitHub Pages, the page's own site first anywhere else, alone when played locally", () => {
  const u = "./far-at-alps-abcd1234.webp";
  expect(sourcesOf(u, PAGES, true)).toEqual([`${SAMPLES_SERVER}far-at-alps-abcd1234.webp`, u]);
  expect(sourcesOf(u, "https://example.org/kerr/", true)).toEqual([u, `${SAMPLES_SERVER}far-at-alps-abcd1234.webp`]);
  expect(sourcesOf(u, "http://localhost:3000/", true)).toEqual([u]);
});

test("never asked of the server: a picture of the site's own, a game played locally, the server itself, offline", () => {
  expect(farUrl("./mode-plane-wide-abcd1234.webp", PAGES, true)).toBeNull();
  for (const page of [
    "http://localhost:3000/",
    "http://127.0.0.1:4100/",
    "http://192.168.1.20:3000/",
    "http://Mac-mini.local:3000/",
    SAMPLES_SERVER,
  ])
    expect(farUrl("./far-at-alps-abcd1234.webp", page, true)).toBeNull();
  expect(farUrl("./far-at-alps-abcd1234.webp", PAGES, false)).toBeNull();
});

test("the site's assembly leaves them out, the server's image takes them back, nginx gives them to the other site", () => {
  const yml = readFileSync(`${import.meta.dir}/../.github/workflows/pages.yml`, "utf8");
  expect(yml).toContain("rm -f _site/far-*");
  expect(yml).toContain("tar -xf site-main/site-main.tar -C _site --wildcards './far-*'");
  const nginx = readFileSync(`${import.meta.dir}/../deploy/nginx.conf`, "utf8");
  const at = nginx.indexOf("location ^~ /far- {");
  expect(at).toBeGreaterThan(0);
  const rule = nginx.slice(at, nginx.indexOf("}\n\n", at));
  expect(rule).toContain('Cross-Origin-Resource-Policy "cross-origin"');
  expect(rule).toContain("video/mp4 mp4");
  // (every file there by that name: the one pattern finds them all)
  for (const f of readdirSync(`${import.meta.dir}/../assets/far`)) expect(f).toMatch(/^far-[A-Za-z0-9-]+\.(webp|mp4)$/);
});

test("every mission, lesson, challenge and airport offered has its picture; every film and scene is one of them", () => {
  const items = [...combatItems(), ...lessonItems(), ...challengeItems()];
  expect(items.length).toBeGreaterThan(40);
  for (const x of items) expect(`${x.id} ${planeArt(x.id) ? "pictured" : "bare"}`).toBe(`${x.id} pictured`);
  for (const a of AIRPORTS) expect(AIRPORT_ART[a.code]).toBeTruthy();
  for (const t of Object.values(TURNTABLES)) expect(t.film).toContain("far-turn-");
  for (const s of Object.values(STAGE_ART)) expect(s).toContain("far-stage-");
});
