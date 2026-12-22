// Which GPU the game draws on, and whether the player should be told (22 Dec 2026, after Louis's laptop). Chrome on
// Windows runs WebGPU on the GPU it gave the whole browser — the integrated one on most laptops with two —, whatever
// the page asks (`powerPreference` is ignored there: Chrome's WebGPU troubleshooting page, crbug 329211593). The page
// cannot pick the dedicated GPU: it can only see it is not on it, and say how — Windows' graphics settings, Chrome's
// `#force-high-performance-gpu` flag, or a .reg file writing Windows' setting (ui/gpu-tip.ts).
//
// The verdict of this start, kept across starts (`kerr.gpuChoice`):
//   - "integrated": a Windows integrated GPU (tier.ts windowsIntegratedGpu) — the help shown until dismissed;
//   - "fixed": an earlier start was on the integrated GPU, this one is not — the change confirmed once, then "ok";
//   - "ok": anything else (a discrete GPU, a Mac, a phone…).
// The renderer observes the adapter as soon as it has it (before the shaders compile: the help comes before the wait
// it would have spared); the title, the settings, the toast and `__bh.gpuChoice` read the verdict and follow it.

import { windowsIntegratedGpu } from "./tier";
import { store } from "./util/storage";

export interface AdapterSeen {
  vendor: string;
  architecture?: string;
  description?: string;
}

export type GpuVerdict =
  | { kind: "integrated"; which: "intel" | "amd"; label: string; dismissed: boolean }
  | { kind: "fixed"; label: string }
  | { kind: "ok"; label: string };

/** the kept memory: the integrated GPU seen at an earlier start (to confirm the change), the help dismissed */
interface Kept {
  was?: "intel" | "amd";
  dismissed?: boolean;
}

export const GPU_CHOICE_KEY = "kerr.gpuChoice";

const VENDOR_NAME: Record<string, string> = {
  nvidia: "NVIDIA",
  amd: "AMD",
  ati: "AMD",
  intel: "Intel",
  apple: "Apple",
  qualcomm: "Qualcomm",
};

/** The adapter in words: its description when the browser gives it (Chrome on Windows often does not), else its
 *  vendor and architecture — "NVIDIA (lovelace)", "Intel (gen-12lp)". */
export function adapterLabel(a: AdapterSeen): string {
  const d = (a.description ?? "").trim();
  if (d) return d;
  const v = (a.vendor ?? "").trim().toLowerCase();
  const name = VENDOR_NAME[v] ?? (v ? v.charAt(0).toUpperCase() + v.slice(1) : "?");
  const arch = (a.architecture ?? "").trim();
  return arch ? `${name} (${arch})` : name;
}

function readKept(): Kept {
  try {
    const v = JSON.parse(store.get(GPU_CHOICE_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
const writeKept = (k: Kept) => (k.was || k.dismissed ? store.set(GPU_CHOICE_KEY, JSON.stringify(k)) : store.remove(GPU_CHOICE_KEY));

/** The verdict for an adapter seen at a start, and the memory it leaves (pure: tests/gpu-choice.test.ts). */
export function judge(a: AdapterSeen, userAgent: string, kept: Kept): { verdict: GpuVerdict; kept: Kept } {
  const label = adapterLabel(a);
  const which = windowsIntegratedGpu({
    userAgent,
    vendor: a.vendor ?? "",
    description: a.description ?? "",
    architecture: a.architecture,
  });
  if (which) return { verdict: { kind: "integrated", which, label, dismissed: !!kept.dismissed }, kept: { ...kept, was: which } };
  // (on the dedicated GPU now, after the integrated one at an earlier start, on Windows: the change worked — said once)
  if (kept.was && /Windows/i.test(userAgent)) return { verdict: { kind: "fixed", label }, kept: {} };
  return { verdict: { kind: "ok", label }, kept };
}

type Listener = (v: GpuVerdict | null) => void;
let verdict: GpuVerdict | null = null;
const listeners = new Set<Listener>();
const emit = () => {
  for (const f of listeners) f(verdict);
};

export const gpuChoice = {
  /** this start's verdict — null until the renderer has its adapter */
  get verdict(): GpuVerdict | null {
    return verdict;
  },
  /** follow the verdict (called at once with the current one); returns the unsubscription */
  onChange(f: Listener): () => void {
    listeners.add(f);
    f(verdict);
    return () => listeners.delete(f);
  },
  /** the renderer's adapter, as soon as it has it (renderer.ts createGraphics) */
  observe(a: AdapterSeen, userAgent = globalThis.navigator?.userAgent ?? "") {
    const r = judge(a, userAgent, readKept());
    writeKept(r.kept);
    verdict = r.verdict;
    emit();
    return verdict;
  },
  /** the help put away ("don't show again"): the title and the toast stop showing it; the Settings' Graphics card keeps it */
  dismiss() {
    writeKept({ ...readKept(), dismissed: true });
    if (verdict?.kind === "integrated") verdict = { ...verdict, dismissed: true };
    emit();
  },
  /** the confirmation said: the verdict becomes "ok" (its memory was already cleared by observe) */
  acknowledge() {
    if (verdict?.kind === "fixed") verdict = { kind: "ok", label: verdict.label };
    emit();
  },
  /** forget everything kept (the help shown again at the next integrated start) */
  reset() {
    store.remove(GPU_CHOICE_KEY);
    if (verdict?.kind === "integrated") verdict = { ...verdict, dismissed: false };
    emit();
  },
};
