// A figure set as on an instrument (docs/PLAN-CARTES-AAA.md C8): typed, stepped, or drawn along its graduated tape — the flight computer's
// fields, the flight plan's.

import { el as h } from "../kit";
import "./dial.css";

/** A figure set as on an instrument: its steppers (⇧ ×10, ⌥ ×0.1), typed, or its tape drawn along. */
export function numField(
  label: string,
  value: number,
  unit: string,
  step: number,
  onChange: (v: number) => void,
  o: { min?: number; max?: number; digits?: number; clamped?: (asked: number, kept: number) => string } = {},
) {
  const w = h("div", "fc-num");
  const l = h("span", "fc-num-l", label);
  const inp = h("input");
  inp.type = "number";
  inp.step = String(step);
  inp.setAttribute("aria-label", unit ? `${label} [${unit}]` : label);
  inp.value = value.toFixed(o.digits ?? 0);
  const u = h("span", "fc-num-u", unit);
  const tape = h("div", "fc-tape");
  // (a value brought into the field's range: said under it, not silently — `clamped` words it)
  const warn = h("span", "fc-num-warn fc-warnc");
  /** px of tape a step */
  const PX = 7;
  const roll = () => tape.style.setProperty("--x", `${(-(Number(inp.value) / step) * PX) % (PX * 10)}px`);
  const set = (v: number, tell = true) => {
    const c = Math.min(Math.max(v, o.min ?? -Infinity), o.max ?? Infinity);
    inp.value = c.toFixed(o.digits ?? 0);
    warn.textContent = o.clamped && Number.isFinite(v) && c !== v ? o.clamped(v, c) : "";
    roll();
    if (tell) onChange(c);
  };
  const bump = (k: number) => (e: MouseEvent) => set(Number(inp.value) + k * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1));
  const minus = h("button", "fc-step", "−");
  const plus = h("button", "fc-step", "+");
  minus.onclick = bump(-1);
  plus.onclick = bump(1);
  inp.onchange = () => set(Number(inp.value));
  inp.onkeydown = (e) => e.stopPropagation();
  // (the tape drawn along: the value follows the hand, told once it is let go)
  let from: { x: number; v: number } | null = null;
  tape.addEventListener("pointerdown", (e) => {
    tape.setPointerCapture(e.pointerId);
    from = { x: e.clientX, v: Number(inp.value) };
  });
  tape.addEventListener("pointermove", (e) => {
    if (from) set(from.v - ((e.clientX - from.x) / PX) * step, false);
  });
  const done = () => {
    if (from) set(Number(inp.value));
    from = null;
  };
  tape.addEventListener("pointerup", done);
  tape.addEventListener("pointercancel", done);
  roll();
  const val = h("span", "fc-num-v");
  val.append(inp, u);
  w.append(l, minus, val, plus, tape);
  if (o.clamped) w.append(warn);
  return {
    el: w,
    get: () => Number(inp.value),
    set: (v: number) => {
      inp.value = v.toFixed(o.digits ?? 0);
      roll();
    },
  };
}
