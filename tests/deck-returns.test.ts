// No control of a flight deck is a trap (the A320's parking brake: its handle set it, no gesture let it go — found writing the
// guides, 29 Dec 2026): on the four real decks (the A320's, the Shuttle's, the H145's, the EC130's), every control worked by every
// gesture of the pointer — clicked, dragged up, dragged down, the wheel up and down — from each state they reach; a state none of
// them leaves, that no other control undoes, is a trap. The deck as it was (its handle that only sets) is its positive witness.
import { describe, expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";
import { type DeckControl, type DeckMesh, parseDeck } from "../src/a320/deck";
import { clickWay, DeckControls, DRAG_PX } from "../src/a320/deckctl";
import { deckChanged, type DeckGame } from "../src/a320/deckgame";
import type { Props } from "../src/a320/rig";

const DECKS = { a320: "a320/a320", shuttle: "shuttle/shuttle", h145: "h145/h145", ec130: "ec130/ec130" };
const load = async (f: string): Promise<DeckMesh> => {
  const b = gunzipSync(new Uint8Array(await Bun.file(`assets/${f}-cockpit.bin`).arrayBuffer()));
  return parseDeck(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};
const GESTURES = ["click", "dragUp", "dragDown", "wheelUp", "wheelDown"] as const;
type Gesture = (typeof GESTURES)[number];

/** what a used-up button leaves on by nature */
const ONCE: Record<string, string> = {
  "controls/fire/cargo/fwddisch": "the forward hold's extinguisher: one bottle, emptied once",
  "controls/fire/cargo/aftdisch": "the aft hold's extinguisher: one bottle, emptied once",
  "controls/apu/agent-btn": "the APU's extinguisher: one bottle, emptied once",
};
const clean = (p: string) => p.replace(/^\//, "");
/** the properties a control writes: its bindings' and its scripts' setprop — not its buttons' travel, drawn, nor the sounds */
const written = (c: DeckControl): Set<string> => {
  const out = new Set<string>();
  for (const a of c.actions)
    for (const b of [...a.bindings, ...(a.up ?? [])]) {
      if (b.property) out.add(clean(b.property));
      for (const m of (b.script ?? "").matchAll(/setprop\("([^"]+)"/g)) out.add(clean(m[1]!));
    }
  return new Set([...out].filter((p) => !/translate|^sim\/sound\//.test(p)));
};

/** the deck's hands: a control worked by a gesture from given properties; the properties after */
const hands = (m: DeckMesh, old = false) => {
  const P: Props = {};
  let at = 0;
  const ctl = new DeckControls(m, P, { ray: () => null, mats: () => null, picker: () => null, call: () => false, changed: () => false });
  ctl.target = () => ({ kind: "control", id: String(at), t: 1 });
  // (the witness: the turn as it was, without the click's actions — a knob the deck only clicks goes one way)
  return (i: number, from: Props, g: Gesture): Props => {
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, from);
    at = i;
    const c = m.controls[i]!;
    if (old && c.type === "knob" && c.actions.every((a) => !a.kind && a.button.includes(0) && !a.button.includes(3))) {
      for (const a of c.actions)
        for (const b of a.bindings)
          if (b.property) P[clean(b.property)] = b.command === "property-assign" ? Number(b.value) : 1;
    } else if (g === "wheelUp" || g === "wheelDown") {
      ctl.move(0, 0);
      ctl.wheel(g === "wheelUp" ? -1 : 1);
    } else {
      ctl.down(0, 0);
      if (g !== "click") ctl.drag(0, (g === "dragUp" ? -1 : 1) * (DRAG_PX + 1));
      ctl.up(g === "click");
    }
    return { ...P };
  };
};

/** the traps of a deck: a control's state no gesture leaves, no other control undoes */
const traps = (m: DeckMesh, old = false): string[] => {
  const work = hands(m, old);
  const writes = m.controls.map(written);
  const start: Props = { ...m.start, "systems/electrical/bus/dc-ess": 28, "systems/electrical/bus/dc-bat": 28 };
  const out: string[] = [];
  m.controls.forEach((_, i) => {
    const mine = [...writes[i]!];
    if (!mine.length) return;
    const key = (P: Props) => mine.map((p) => `${P[p] ?? 0}`).join("|");
    const seen = new Set([key(start)]);
    let front: Props[] = [start];
    // (a window turned without end — the altitude's, the pressure's — is no trap: some forty places are enough)
    while (front.length && seen.size < 40) {
      const next: Props[] = [];
      for (const s of front) {
        const k = key(s);
        const after = GESTURES.map((g) => work(i, s, g));
        if (after.every((a) => key(a) === k)) {
          const stuck = mine.filter(
            (p) => `${s[p] ?? 0}` !== `${start[p] ?? 0}` && !(p in ONCE) && !writes.some((w, j) => j !== i && w.has(p)),
          );
          if (stuck.length) out.push(`${m.controls[i]!.label ?? m.controls[i]!.objects[0]}: ${stuck.join(", ")}`);
        }
        for (const a of after) if (!seen.has(key(a))) (seen.add(key(a)), next.push(a));
      }
      front = next;
    }
  });
  return out;
};

describe("no control of a flight deck is a trap", () => {
  for (const [name, f] of Object.entries(DECKS))
    test(`${name}: every control, every gesture`, async () => {
      expect(traps(await load(f))).toEqual([]);
    }, 30_000);

  test("witness: a handle that only sets is seen (the A320's as it was)", async () => {
    const seen = traps(await load(DECKS.a320), true).join(" · ");
    expect(seen).toContain("Parking brake: controls/gear/brake-parking");
    expect(seen).toContain("IDG1Prot: controls/OH/protectors/idg1");
  }, 30_000);
});

describe("a click turns a knob of two places there and back", () => {
  test("the way of the click: two places back from the second, more go on", () => {
    const two = [{ command: "property-adjust", property: "/a", min: "0", max: "1", wrap: "false" }];
    expect(clickWay(two, {})).toBe(1);
    expect(clickWay(two, { a: 1 })).toBe(-1);
    const cycle = (value: string[]) => [{ command: "property-cycle", property: "a", wrap: "false", value }];
    expect(clickWay(cycle(["0", "1"]), { a: 0 })).toBe(1);
    expect(clickWay(cycle(["0", "1"]), { a: 1 })).toBe(-1);
    expect(clickWay(cycle(["0", "1", "2"]), { a: 2 })).toBe(1);
    // (a dimmer, twenty notches: a click goes on)
    expect(clickWay([{ command: "property-adjust", property: "a", min: "0", max: "1", factor: "0.05", wrap: "false" }], { a: 1 })).toBe(1);
  });

  test("the A320's parking brake: clicked set, clicked let go, dragged and wheeled too — in the game", async () => {
    const m = await load(DECKS.a320);
    const i = m.controls.findIndex((c) => c.label === "Parking brake");
    const said: string[] = [];
    const craft = { a320Park: false };
    const game = { craft, toast: (s: string) => void said.push(s), changed: () => {} } as unknown as DeckGame;
    const P: Props = {};
    const ctl = new DeckControls(m, P, {
      ray: () => null,
      mats: () => null,
      picker: () => null,
      call: () => false,
      changed: (p, v) => deckChanged(game, P, p, v),
    });
    ctl.target = () => ({ kind: "control", id: String(i), t: 1 });
    const click = () => (ctl.down(0, 0), ctl.up(true));
    click();
    expect(craft.a320Park).toBeTrue();
    click();
    expect(craft.a320Park).toBeFalse();
    ctl.move(0, 0);
    ctl.wheel(-1);
    expect(craft.a320Park).toBeTrue();
    ctl.wheel(1);
    expect(craft.a320Park).toBeFalse();
    expect(said.length).toBe(4);
  });
});
