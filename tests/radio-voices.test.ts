import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layRadio, type RadioLine, schedule, voiceFor } from "./e2e/lib/radio-voices";

// The airport film's radio said after the capture (VIDEOS-PROMO §10): one voice a crew for the whole film, the tower's its own; one
// speaker at a time on the frequency; nothing begun past the film's end.

const line = (f: number, who: RadioLine["who"], id: string, lang: RadioLine["lang"] = "fr"): RadioLine => ({ f, who, id, lang, text: "…" });

test("the tower's voice its own, each crew's the same for all its lines, by language", () => {
  expect(voiceFor(line(0, "tower", "a"))).toEqual({ kind: "aura", model: "aura-2-agathe-fr" });
  expect(voiceFor(line(0, "tower", "a", "en"))).toEqual({ kind: "aura", model: "aura-2-athena-en" });
  expect(voiceFor(line(0, "pilot", "4ca1f2"))).toEqual(voiceFor(line(99, "pilot", "4ca1f2")));
  const many = new Set(["a1", "b2", "c3", "d4", "e5", "f6", "g7", "h8"].map((id) => JSON.stringify(voiceFor(line(0, "pilot", id)))));
  expect(many.size).toBeGreaterThan(2);
  for (const id of ["a1", "b2", "c3"]) {
    const v = voiceFor(line(0, "pilot", id, "en"));
    expect(v.kind === "aura" && v.model.endsWith("-en")).toBe(true);
  }
});

test("one speaker at a time: a line waits for the one before and a breath; none begun past the film's end", () => {
  const L = [line(24, "pilot", "a"), line(30, "tower", "a"), line(240, "pilot", "b"), line(470, "pilot", "c")];
  const s = schedule(L, [3, 2.5, 2, 2], 24, 20);
  expect(s.map((x) => x.i)).toEqual([0, 1, 2]);
  expect(s[0]!.at).toBe(1);
  // (frame 30 is 1.25 s — the pilot speaks until 4 s, a breath: 4.35 s)
  expect(s[1]!.at).toBeCloseTo(4.35, 6);
  expect(s[2]!.at).toBe(10);
});

// (the CI's runner has no ffmpeg)
const FF = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
test.skipIf(!existsSync(FF))("the film's sound goes on after the last line said, to its own end", () => {
  const dir = mkdtempSync(join(tmpdir(), "radio-"));
  try {
    const tone = (f: number, s: number, file: string) =>
      Bun.spawnSync([FF, "-y", "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=${f}:sample_rate=48000:duration=${s}`, file]);
    tone(110, 6, join(dir, "game.wav"));
    tone(900, 1, join(dir, "line.wav"));
    expect(layRadio(FF, join(dir, "game.wav"), [{ file: join(dir, "line.wav"), at: 1 }], join(dir, "out.wav"))).toBeNull();
    const s = (a: string[]) => Bun.spawnSync([FF.replace(/ffmpeg$/, "ffprobe"), "-v", "error", ...a, join(dir, "out.wav")]).stdout;
    expect(Number(s(["-show_entries", "format=duration", "-of", "csv=p=0"]).toString())).toBeCloseTo(6, 1);
    // (and it is heard there, not padded with silence)
    const end = Bun.spawnSync([FF, "-ss", "5", "-i", join(dir, "out.wav"), "-af", "volumedetect", "-f", "null", "-"]).stderr.toString();
    expect(Number(/mean_volume: (-?[\d.]+)/.exec(end)?.[1])).toBeGreaterThan(-40);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
