// A Circuit Playground on the page's serial port, for the panel's e2e (pupitre.e2e.test.ts bundles this file and puts it in the page before
// its own scripts): the board's own code at the end of a cable, on the wall's clock, its fingers given by the test. It has been allowed to
// nobody: the page must ask for it by a click.
import { CONTACTS } from "../../../src/pupitre/link";
import { FakeBoard } from "../../pupitre-world";

const board = new FakeBoard(() => performance.now());
const heard: (() => void)[] = [];
let asked = 0;
Object.defineProperty(navigator, "serial", {
  configurable: true,
  value: {
    requestPort: async () => (asked++, board),
    getPorts: async () => (asked ? [board] : []),
    addEventListener: (type: string, f: () => void) => void (type === "connect" && heard.push(f)),
  },
});
setInterval(() => board.step(), 10);
(globalThis as Record<string, unknown>).__cpx = {
  board,
  asked: () => asked,
  /** allowed on an earlier day: taken up by itself once its setting is on */
  allow: () => void asked++,
  finger(c: (typeof CONTACTS)[number], down: boolean) {
    const f = board.fingers;
    const i = CONTACTS.indexOf(c);
    if (i < 2) f.buttons = down ? f.buttons | (1 << i) : f.buttons & ~(1 << i);
    else f.touch = down ? f.touch | (1 << (i - 2)) : f.touch & ~(1 << (i - 2));
  },
  pull: () => board.pull(),
  plugged: () => heard.map((f) => f()),
  look: () => Array.from(board.board.look(performance.now())),
};
