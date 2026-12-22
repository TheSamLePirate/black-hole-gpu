// The GPU's verdict (src/gpu-choice.ts) and the help's files (src/ui/gpu-tip.ts): a Windows laptop on its integrated GPU
// is told, the next start on the dedicated one is confirmed once, a Mac or a discrete GPU is never told — and the .reg
// writes exactly Windows' per-program preference.
import { afterEach, beforeAll, expect, test } from "bun:test";
import { adapterLabel, GPU_CHOICE_KEY, gpuChoice, judge } from "../src/gpu-choice";
import { flagUrl, regFile } from "../src/ui/gpu-tip";

const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const EDGE = `${WIN} Edg/143.0.0.0`;
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
// (Louis's laptop, 21 Dec 2026: Chrome gave "intel"/"gen-12lp" by default, "nvidia"/"lovelace" after the setting, no description)
const INTEL = { vendor: "intel", architecture: "gen-12lp", description: "" };
const NVIDIA = { vendor: "nvidia", architecture: "lovelace", description: "" };

// (a localStorage for the store: bun test has none)
beforeAll(() => {
  if (typeof globalThis.localStorage === "undefined") {
    const m = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    } as Storage;
  }
});
afterEach(() => localStorage.removeItem(GPU_CHOICE_KEY));

test("the adapter in words: its description, else vendor and architecture", () => {
  expect(adapterLabel(NVIDIA)).toBe("NVIDIA (lovelace)");
  expect(adapterLabel(INTEL)).toBe("Intel (gen-12lp)");
  expect(adapterLabel({ vendor: "nvidia", description: "NVIDIA GeForce RTX 4060 Laptop GPU" })).toBe("NVIDIA GeForce RTX 4060 Laptop GPU");
  expect(adapterLabel({ vendor: "" })).toBe("?");
});

test("judge: integrated on Windows → told; dedicated after it → fixed once; a Mac or a discrete GPU → never told", () => {
  const a = judge(INTEL, WIN, {});
  expect(a.verdict).toEqual({ kind: "integrated", which: "intel", label: "Intel (gen-12lp)", dismissed: false });
  expect(a.kept.was).toBe("intel");
  const b = judge(NVIDIA, WIN, a.kept);
  expect(b.verdict.kind).toBe("fixed");
  expect(b.kept).toEqual({});
  expect(judge(NVIDIA, WIN, b.kept).verdict.kind).toBe("ok");
  // (negative witnesses: never "integrated" off Windows nor on a discrete GPU, never "fixed" without an earlier integrated start)
  expect(judge(INTEL, MAC, {}).verdict.kind).toBe("ok");
  expect(judge(NVIDIA, WIN, {}).verdict.kind).toBe("ok");
  expect(judge({ vendor: "intel", description: "Intel(R) Arc(TM) A770 Graphics" }, WIN, {}).verdict.kind).toBe("ok");
  // (dismissed: still integrated, said dismissed)
  expect(judge(INTEL, WIN, { dismissed: true }).verdict).toMatchObject({ kind: "integrated", dismissed: true });
});

test("gpuChoice: observed, followed, dismissed, confirmed, kept across starts", () => {
  const seen: (string | null)[] = [];
  const off = gpuChoice.onChange((v) => seen.push(v ? `${v.kind}${v.kind === "integrated" && v.dismissed ? "-dismissed" : ""}` : null));
  gpuChoice.observe(INTEL, WIN);
  gpuChoice.dismiss();
  expect(JSON.parse(localStorage.getItem(GPU_CHOICE_KEY)!)).toEqual({ was: "intel", dismissed: true });
  // (the next start: the dedicated GPU)
  gpuChoice.observe(NVIDIA, WIN);
  expect(localStorage.getItem(GPU_CHOICE_KEY)).toBeNull();
  gpuChoice.acknowledge();
  off();
  expect(seen.slice(-4)).toEqual(["integrated", "integrated-dismissed", "fixed", "ok"]);
});

test("the .reg: Windows' per-program high-performance preference for Chrome and Edge, and its undo", () => {
  const r = regFile();
  expect(r.startsWith("Windows Registry Editor Version 5.00\r\n\r\n")).toBe(true);
  expect(r).toContain("[HKEY_CURRENT_USER\\Software\\Microsoft\\DirectX\\UserGpuPreferences]\r\n");
  expect(r).toContain('"C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe"="GpuPreference=2;"\r\n');
  expect(r).toContain('"C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe"="GpuPreference=2;"');
  expect(r).not.toMatch(/\r?[^\r]\n/); // CRLF only
  expect([...r].every((c) => c.charCodeAt(0) < 128)).toBe(true); // ASCII: regedit reads it as ANSI
  const u = regFile(true);
  expect(u).toContain('"C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe"=-\r\n');
  expect(u).not.toContain("GpuPreference=");
});

test("the flag's address: Edge's own in Edge, Chrome's elsewhere", () => {
  expect(flagUrl(WIN)).toBe("chrome://flags/#force-high-performance-gpu");
  expect(flagUrl(EDGE)).toBe("edge://flags/#force-high-performance-gpu");
});
