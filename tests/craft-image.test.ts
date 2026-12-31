import { expect, test } from "bun:test";

// The craft's image keeps the last craft drawn: read when none is drawn, it leaves that craft's outline on the view (Sam, 31 Dec 2026,
// the Ranger of `game:artemis` on the Golden Gate film). One place says whether it is drawn (`craftDrawn`), one hands its image
// (`craftImage`, null otherwise). Its behaviour is proved by tests/e2e/craft-hidden.e2e.test.ts.
const src = await Bun.file("src/renderer.ts").text();

/** what a renderer's text does wrong with the craft's image */
function strayReaders(text: string): string[] {
  const out: string[] = [];
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /private craftDrawn\(/.test(l));
  const image = lines.findIndex((l, i) => i > start && /private craftImage\(/.test(l));
  const end = lines.findIndex((l, i) => i > image && /^ {2}\}/.test(l));
  lines.forEach((l, i) => {
    if (start >= 0 && i >= start && i <= end) return;
    // (a bind group's view is always bound: its reader has the display's flag, or the craft's box — zero when none is drawn)
    if (/this\.ship\.target\([^)]*\)\.(resolved|scene)\b(?!\.createView\(\) \})/.test(l)) out.push(`${i + 1}: ${l.trim()}`);
    if (/craftsShown\) && this\.ship\.ready/.test(l)) out.push(`${i + 1}: ${l.trim()}`);
  });
  return out;
}

test("the craft's image is read through craftImage alone", () => {
  expect(src).toContain("private craftDrawn(");
  expect(strayReaders(src)).toEqual([]);
});

test("positive witness: a reader of its own, and a condition without the hidden craft, are seen", () => {
  const at = src.replace(
    "craft: this.craftImage(t, s),",
    "craft: this.ship.ready ? { image: this.ship.target(t.hdr).resolved, rect: this.ship.rectFor(t.hdr) } : null,",
  );
  expect(at).not.toBe(src);
  expect(strayReaders(at)).toHaveLength(1);
  expect(strayReaders(`${src}\n      (s.ship || this.craftsShown) && this.ship.ready ? 1 : 0,`)).toHaveLength(1);
});
