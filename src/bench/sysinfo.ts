// What the benchmark ran on: the GPU as WebGPU names it, its features and key limits, the browser's platform and engine (no full user
// agent: the machine sheet's rule — quality/machine-sheet.ts browserOf), the screen — nothing that identifies a person.
import { browserOf } from "../quality/machine-sheet";
import type { BenchReport } from "./report";

interface AdapterInfo {
  vendor: string;
  architecture: string;
  description: string;
  fallback?: boolean;
  features?: string[];
  limits?: Record<string, number>;
}

export function systemInfo(a: AdapterInfo | null | undefined): Pick<BenchReport, "browser" | "gpu" | "features" | "limits" | "screen"> {
  const mq = (q: string) => typeof matchMedia !== "undefined" && matchMedia(q).matches;
  const limits: Record<string, number> = {};
  for (const [k, v] of Object.entries(a?.limits ?? {})) if (typeof v === "number" && Number.isFinite(v)) limits[k] = v;
  return {
    browser: browserOf(navigator as Parameters<typeof browserOf>[0]),
    gpu: {
      vendor: a?.vendor ?? "",
      architecture: a?.architecture ?? "",
      description: a?.description ?? "",
      fallback: !!a?.fallback,
    },
    features: [...(a?.features ?? [])].slice(0, 64),
    limits,
    screen: {
      css: [screen.width, screen.height],
      dpr: devicePixelRatio,
      gamut: mq("(color-gamut: rec2020)") ? "rec2020" : mq("(color-gamut: p3)") ? "p3" : "srgb",
      hdr: mq("(dynamic-range: high)"),
    },
  };
}
