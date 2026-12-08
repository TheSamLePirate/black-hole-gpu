// The Labo's line under "Watch the invariants" (docs/PLAN-VERIFICATION-REELLE.md V3): what __bh.verify's monitor says now — clean
// or its violations, the frames watched, the guidance state — and its witness, run on the live game (nothing written to it): the
// proof the monitor sees what it claims to see, there for the player as for an e2e.
import type { CameraController } from "../controls";
import { t, tf } from "../i18n";
import { verifyMonitor } from "../verify/runtime";

export function verifyLine(camera: () => CameraController | null): HTMLElement {
  const root = document.createElement("div");
  root.className = "ek";
  root.dataset.testid = "settings-verify-line";
  const state = document.createElement("span");
  state.className = "ek-state";
  const note = document.createElement("span");
  note.className = "ek-state";
  const button = (label: string, id: string, fn: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sp-link";
    b.textContent = label;
    b.dataset.testid = id;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      fn();
    });
    return b;
  };
  const show = () => {
    const r = verifyMonitor.report(camera());
    state.textContent = !verifyMonitor.watching
      ? t("Not watching")
      : r.ok
        ? tf("Clean — {0} frames, now {1}", r.frames, r.state)
        : tf("{0} violation(s): {1}", r.violations.length, r.violations.map((v) => v.id).join(", "));
    state.title = r.violations.map((v) => `${v.id} — ${v.why} (${v.frames})`).join("\n");
  };
  root.append(
    state,
    button(t("Witness"), "settings-verify-witness", () => {
      const c = camera();
      if (!c) return;
      const w = verifyMonitor.witness(c);
      note.textContent = w.caught ? t("witness caught: the monitor sees") : t("witness MISSED: the monitor is blind");
    }),
    button(t("Reset"), "settings-verify-reset", () => {
      verifyMonitor.reset();
      note.textContent = "";
      show();
    }),
    note,
  );
  show();
  // (live while it is on screen: stopped once the Labo let it go)
  let shown = false;
  const iv = setInterval(() => {
    if (root.isConnected) {
      shown = true;
      show();
    } else if (shown) clearInterval(iv);
  }, 500);
  return root;
}
