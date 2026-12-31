import { expect, test } from "bun:test";
import { AlarmDesk } from "../src/audio/alarmdesk";
import { LeftBehind } from "../src/audio/leftbehind";
import { Speech, type VoiceLine } from "../src/audio/voice";
import { LastAlarm } from "../src/ui/alarmstrip";

// What is said and written of a craft, of a fight, goes with it, and nothing else does (src/audio/leftbehind.ts).
const page = () => {
  const on: string[] = [];
  const voice = new Speech({ lang: () => "en", volume: () => 0, enabled: () => false, onStart: (l) => on.push(l.text), onEnd: () => {} });
  const alarms = new AlarmDesk();
  return { on, voice, alarms, left: new LeftBehind(voice, alarms) };
};
const FIGHT: VoiceLine = { text: "2 bandits, the nearest 356", speaker: "awacs", priority: 2, about: "fight" };
const HEIGHT: VoiceLine = { text: "one hundred", speaker: "callout", priority: 2, about: "craft" };
const KEPT: VoiceLine[] = [
  { text: "Ana — on your left", speaker: "wingman", priority: 2, radio: true },
  { text: "Houston, go", speaker: "mission", priority: 2, radio: true },
  { text: "I am here", speaker: "tars", priority: 2 },
];

test("the fight over, the craft left: their lines cut and dropped, a room's, a mission's and TARS's said", () => {
  const { on, voice, left } = page();
  left.step("f35", true);
  for (const l of [FIGHT, HEIGHT, KEPT[0]!, { ...FIGHT, text: "1 bandit" }, KEPT[1]!, KEPT[2]!]) voice.say(l);
  expect(voice.queue.current?.text).toBe(FIGHT.text);
  left.step("h145", false);
  expect(on).toEqual([FIGHT.text, KEPT[0]!.text]);
  expect(voice.queue.waiting).toBe(2);
  voice.cut();
  voice.stop();
});

test("the fight over in the same craft: its heights still said; the same fight in another craft of it: its lines too", () => {
  const { voice, left } = page();
  left.step("f35", true);
  voice.say(HEIGHT);
  voice.say(FIGHT);
  left.step("f35", false);
  expect([voice.queue.current?.text, voice.queue.waiting]).toEqual([HEIGHT.text, 0]);
  voice.stop();
  left.step("f35", true);
  voice.say(FIGHT);
  left.step("a320", true);
  expect(voice.queue.current?.text).toBe(FIGHT.text);
  voice.stop();
});

test("the alarms of the craft left: neither its one-shots nor the last one « over »; a missile of a fight that goes on stays", () => {
  const { alarms, left } = page();
  const strip = new LastAlarm();
  const written = (now: number) => {
    const F = alarms.step(now, true);
    const over = strip.step(F.shown, now, Math.max(alarms.silencedAt, alarms.leftAt));
    return over ? [`${over.id} over`] : F.shown.map((a) => a.id);
  };
  left.step("ranger", false);
  alarms.raise("collision");
  alarms.event("a320-ap-off");
  expect(written(100).sort()).toEqual(["a320-ap-off", "collision"]);
  // (the witness: the craft kept, both still written)
  expect(written(200)).toEqual(["a320-ap-off"]);
  left.step("f35", false);
  expect(written(300)).toEqual([]);
  // (a condition of the craft taken is written at once)
  alarms.raise("terrain");
  expect(written(400)).toEqual(["terrain"]);
  left.step("f35", true);
  alarms.event("launch");
  alarms.event("a320-chime");
  written(500);
  left.step("a320", true);
  expect(written(600)).toEqual(["launch"]);
});
