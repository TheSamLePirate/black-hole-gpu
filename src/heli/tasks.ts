import type { Text } from "../i18n";

// The helicopters' lessons and rescues (docs/PLAN-NAVETTE-HELICOPTERES.md, H7): each a list of steps — what is said, where it is done, what
// ends it —, judged on the live flight, never paused, marked at its end out of 100. A lesson is flown where it is taken; a rescue has its real
// place, someone waiting there, the hoist, and where they are brought. Pure: the controller (controller/helitask.ts) feeds a sample a frame.

export type HeliTaskId = "hover" | "circuit" | "pad" | "autorotation" | "sling" | "mountain" | "sea" | "night";

/** Where the one looked for is: waiting there, in the rescuer's arms on the cable, aboard, set down, lost */
export type Person = "waiting" | "found" | "harnessed" | "aboard" | "safe" | "lost";

/** What a task reads of the flight each frame [m, m/s, s, °] */
export interface TaskSample {
  dt: number;
  onGround: boolean;
  /** its skids over the floor under it */
  agl: number;
  /** from where the task began: east, north */
  east: number;
  north: number;
  /** how far it is from the step's place, level (Infinity: the step has none) */
  dist: number;
  /** its speed over the ground, its climb, how much it has turned [°] since the last frame */
  speed: number;
  climb: number;
  turned: number;
  /** its rotor's speed (1: 100 %), how many engines turn, the hardest touch of the ground so far */
  nr: number;
  engines: number;
  touch: number;
  /** what hangs: on the hook, on the hoist; how far it leans [°]; the crate's distance from the step's place, lying there */
  hook: boolean;
  hoist: boolean;
  lean: number;
  crate: number | null;
  person: Person;
  lost: boolean;
}

/** A place of a task: metres ahead and to the right of where it began, or a real one [°] */
export type TaskPlace = { along: number; across: number } | { lat: number; lon: number };

export interface TaskStep {
  say: Text;
  /** its place among the task's */
  at?: string;
  /** what the controller does as it begins */
  act?: "crate" | "cut";
  until: (s: TaskSample, r: TaskRun) => boolean;
  /** held so long [s] */
  hold?: number;
}
export interface HeliTask {
  id: HeliTaskId;
  kind: "lesson" | "rescue";
  title: Text;
  brief: Text;
  level: 1 | 2 | 3;
  /** where it begins (none: where the helicopter is): on the ground, or so high over it at this speed; its hour (UTC) */
  start?: { lat: number; lon: number; hdg: number; date: string };
  air?: { agl: number; speed: number };
  places: Record<string, TaskPlace & { name: Text }>;
  /** where someone waits, on what, how far off they are seen without being looked for [m]; where they are brought */
  person?: { at: string; on: "ground" | "raft"; to: string; dark?: boolean };
  /** the painted pad of a landing */
  pad?: string;
  steps: TaskStep[];
  marks: (r: TaskRun) => Record<string, number>;
}

/** 1 at `good` or better, 0 at `bad` or worse */
const share = (x: number, good: number, bad: number) => Math.max(0, Math.min(1, (bad - x) / (bad - good)));
const pts = (most: number, x: number, good: number, bad: number) => Math.round(most * share(x, good, bad));
const landed = (s: TaskSample) => s.onGround && s.speed < 0.6;

const GO_UP: TaskStep = {
  say: { fr: "Décollez : ↑ pour monter, ou U tout seul", en: "Take off: ↑ to climb, or U by itself" },
  until: (s) => s.agl > 4,
};
/** the hoist's steps over someone: hover, the rescuer down, both up */
const HOIST: TaskStep[] = [
  {
    say: { fr: "Stationnaire juste au-dessus, à 15 m environ", en: "Hover right over them, some 15 m up" },
    at: "person",
    until: (s) => s.dist < 6 && s.speed < 1.5 && s.agl < 45,
    hold: 2,
  },
  {
    say: {
      fr: "G : le sauveteur descend. Tenez la place, il attache la personne",
      en: "G: the rescuer goes down. Hold there, he straps them in",
    },
    at: "person",
    until: (s) => s.person === "harnessed",
  },
  { say: { fr: "G : remontez-les", en: "G: bring them up" }, at: "person", until: (s) => s.person === "aboard" },
];
const BRING = (fr: string, en: string): TaskStep => ({
  say: { fr, en },
  at: "home",
  until: (s) => landed(s) && s.dist < 25 && s.person === "safe",
});
/** a rescue's marks: how long it took against a good pilot's time, how still the cable was kept, how gently it was set down */
const rescued =
  (good: number, slow: number): HeliTask["marks"] =>
  (r) => ({
    time: pts(50, r.t, good, slow),
    cable: pts(25, r.lean, 12, 45),
    touch: pts(25, r.touch, 0.9, 3),
  });

export const HELI_TASKS: readonly HeliTask[] = [
  {
    id: "hover",
    kind: "lesson",
    level: 1,
    title: { fr: "Le stationnaire", en: "The hover" },
    brief: {
      fr: "Monter à 5 m, tenir sa place 10 s, tourner sur place, se poser en douceur.",
      en: "Climb to 5 m, hold your place 10 s, turn on the spot, land softly.",
    },
    places: { start: { along: 0, across: 0, name: { fr: "le départ", en: "the start" } } },
    steps: [
      {
        say: { fr: "↑ : montez à 5 m, puis lâchez tout", en: "↑: climb to 5 m, then let go" },
        at: "start",
        until: (s) => Math.abs(s.agl - 5) < 1.5,
        hold: 2,
      },
      {
        say: { fr: "Tenez votre place, 10 s, à 3 m près", en: "Hold your place, 10 s, within 3 m" },
        at: "start",
        until: (s, r) => r.keep(s.dist, s.dt) && s.dist < 3 && Math.abs(s.agl - 5) < 2.5,
        hold: 10,
      },
      {
        say: { fr: "Un demi-tour sur place (Q ou D), sans dériver", en: "Half a turn on the spot (A or D), not drifting" },
        at: "start",
        until: (_, r) => Math.abs(r.turn) > 170,
      },
      { say: { fr: "↓ : posez-vous en douceur", en: "↓: land softly" }, at: "start", until: landed },
    ],
    marks: (r) => ({ place: pts(40, r.rms, 0.8, 3), spot: pts(25, r.end, 1.5, 8), touch: pts(35, r.touch, 0.7, 2.5) }),
  },
  {
    id: "circuit",
    kind: "lesson",
    level: 1,
    title: { fr: "Partir, virer, s'arrêter", en: "Out, round and stop" },
    brief: {
      fr: "Prendre 110 km/h, passer deux balises, revenir s'arrêter au-dessus du départ et s'y poser.",
      en: "Gather 110 km/h, pass two marks, come back to a stop over the start and land there.",
    },
    places: {
      start: { along: 0, across: 0, name: { fr: "le départ", en: "the start" } },
      far: { along: 1000, across: 0, name: { fr: "balise 1", en: "mark 1" } },
      side: { along: 700, across: 700, name: { fr: "balise 2", en: "mark 2" } },
    },
    steps: [
      GO_UP,
      {
        say: { fr: "Manche en avant : 110 km/h, au-dessus de 30 m", en: "Stick ahead: 110 km/h, over 30 m up" },
        at: "far",
        until: (s) => s.speed > 30 && s.agl > 25,
      },
      { say: { fr: "Passez la balise 1", en: "Pass mark 1" }, at: "far", until: (s) => s.dist < 90 },
      { say: { fr: "Virez vers la balise 2", en: "Turn to mark 2" }, at: "side", until: (s) => s.dist < 90 },
      {
        say: { fr: "Revenez vous arrêter au-dessus du départ, sous 20 m", en: "Come back to a stop over the start, under 20 m" },
        at: "start",
        until: (s) => s.dist < 15 && s.speed < 2 && s.agl < 20,
        hold: 2,
      },
      { say: { fr: "Posez-vous", en: "Land" }, at: "start", until: landed },
    ],
    marks: (r) => ({ time: pts(40, r.t, 130, 300), spot: pts(35, r.end, 3, 20), touch: pts(25, r.touch, 0.8, 3) }),
  },
  {
    id: "pad",
    kind: "lesson",
    level: 2,
    title: { fr: "Se poser sur le H", en: "Land on the H" },
    brief: {
      fr: "Rejoindre l'hélisurface à 400 m et s'y poser : au centre, en douceur, sans glisser.",
      en: "Reach the pad 400 m away and land on it: on its middle, softly, not sliding.",
    },
    places: { pad: { along: 400, across: 60, name: { fr: "le H", en: "the H" } } },
    pad: "pad",
    steps: [
      GO_UP,
      { say: { fr: "Rejoignez le H", en: "Reach the H" }, at: "pad", until: (s) => s.dist < 40 },
      { say: { fr: "Posez-vous dessus", en: "Land on it" }, at: "pad", until: landed },
    ],
    marks: (r) => ({ spot: pts(50, r.end, 1, 10), touch: pts(35, r.touch, 0.7, 2.5), time: pts(15, r.t, 70, 200) }),
  },
  {
    id: "autorotation",
    kind: "lesson",
    level: 3,
    title: { fr: "L'autorotation", en: "The autorotation" },
    brief: {
      fr: "À 400 m, les deux moteurs s'arrêtent : levier en bas, 120 km/h, l'arrondi, le levier au dernier moment.",
      en: "At 400 m both engines stop: lever down, 120 km/h, the flare, the lever at the last moment.",
    },
    air: { agl: 400, speed: 35 },
    places: {},
    steps: [
      {
        say: { fr: "En palier, 120 km/h. Les moteurs vont s'arrêter", en: "Level, 120 km/h. The engines are about to stop" },
        until: () => true,
        hold: 5,
      },
      {
        say: {
          fr: "Moteurs arrêtés ! Levier en bas, gardez 120 km/h ; à 30 m cabrez, puis levier en haut pour toucher",
          en: "Engines out! Lever down, keep 120 km/h; at 30 m raise the nose, then the lever up to touch",
        },
        act: "cut",
        until: landed,
      },
    ],
    marks: (r) => ({ touch: pts(60, r.touch, 1.5, 5.5), rotor: pts(25, 1 - r.nr, 0.12, 0.4), slide: pts(15, r.slide, 6, 25) }),
  },
  {
    id: "sling",
    kind: "lesson",
    level: 2,
    title: { fr: "La charge au crochet", en: "The load on the hook" },
    brief: {
      fr: "Prendre la caisse de 600 kg, la porter à 250 m sans la balancer, la poser sur le H.",
      en: "Take the 600 kg crate, carry it 250 m without swinging it, set it down on the H.",
    },
    places: {
      crate: { along: 40, across: 0, name: { fr: "la caisse", en: "the crate" } },
      pad: { along: 250, across: 80, name: { fr: "le H", en: "the H" } },
    },
    pad: "pad",
    steps: [
      { ...GO_UP, act: "crate" },
      {
        say: { fr: "Stationnaire au-dessus de la caisse, sous 15 m, puis P", en: "Hover over the crate, under 15 m, then P" },
        at: "crate",
        until: (s) => s.hook,
      },
      { say: { fr: "Montez à 25 m : elle décolle", en: "Climb to 25 m: it lifts off" }, at: "pad", until: (s) => s.hook && s.agl > 20 },
      {
        say: { fr: "Portez-la au H, doucement", en: "Carry it to the H, gently" },
        at: "pad",
        until: (s) => s.hook && s.dist < 12 && s.speed < 2,
      },
      {
        say: { fr: "Descendez jusqu'à la poser, puis P la lâche", en: "Come down until it stands, then P lets it go" },
        at: "pad",
        until: (s) => !s.hook && s.crate !== null,
      },
    ],
    marks: (r) => ({ spot: pts(45, r.crate, 1.5, 12), swing: pts(35, r.lean, 10, 40), time: pts(20, r.t, 130, 360) }),
  },
  {
    id: "mountain",
    kind: "rescue",
    level: 2,
    title: { fr: "L'alpiniste de la Mer de Glace", en: "The climber on the Mer de Glace" },
    brief: {
      fr: "De l'hélistation des Bois, à Chamonix : un alpiniste blessé attend sur le glacier, à 2 060 m, un fumigène orange près de lui.",
      en: "From the DZ des Bois, at Chamonix: a hurt climber waits on the glacier, 2,060 m up, an orange smoke by him.",
    },
    start: { lat: 45.93893, lon: 6.89584, hdg: 120, date: "2026-07-10T08:30:00Z" },
    places: {
      person: { lat: 45.905, lon: 6.942, name: { fr: "l'alpiniste", en: "the climber" } },
      home: { lat: 45.93893, lon: 6.89584, name: { fr: "la DZ des Bois", en: "the DZ des Bois" } },
    },
    person: { at: "person", on: "ground", to: "home" },
    pad: "home",
    steps: [
      GO_UP,
      {
        say: { fr: "Remontez la vallée jusqu'au glacier : le fumigène orange", en: "Up the valley to the glacier: the orange smoke" },
        at: "person",
        until: (s) => s.dist < 200,
      },
      ...HOIST,
      BRING("Ramenez-le à la DZ des Bois et posez-vous", "Bring him back to the DZ des Bois and land"),
    ],
    marks: rescued(480, 1100),
  },
  {
    id: "sea",
    kind: "rescue",
    level: 2,
    title: { fr: "Le radeau au large de Porquerolles", en: "The raft off Porquerolles" },
    brief: {
      fr: "De la base d'Hyères : un naufragé dérive sur son radeau, à 14 km au sud-est. Armez les flotteurs avant la mer.",
      en: "From the base at Hyères: a castaway drifts on a raft 14 km to the south-east. Arm the floats before the sea.",
    },
    start: { lat: 43.0948, lon: 6.1484, hdg: 150, date: "2026-07-10T15:30:00Z" },
    places: {
      person: { lat: 43.02, lon: 6.285, name: { fr: "le radeau", en: "the raft" } },
      home: { lat: 43.0948, lon: 6.1484, name: { fr: "la base d'Hyères", en: "the base at Hyères" } },
    },
    person: { at: "person", on: "raft", to: "home" },
    pad: "home",
    steps: [
      GO_UP,
      { say: { fr: "Cap au sud-est, au-dessus de la mer", en: "South-east, over the sea" }, at: "person", until: (s) => s.dist < 200 },
      ...HOIST,
      BRING("Ramenez-le à la base d'Hyères et posez-vous", "Bring him back to the base at Hyères and land"),
    ],
    marks: rescued(660, 1500),
  },
  {
    id: "night",
    kind: "rescue",
    level: 3,
    title: { fr: "La nuit dans les calanques", en: "Night in the calanques" },
    brief: {
      fr: "Une randonneuse perdue dans la calanque de Sugiton, de nuit. Trouvez-la au projecteur, treuillez-la, posez-vous sur le toit de la Timone, à Marseille.",
      en: "A hiker lost by the calanque of Sugiton, at night. Find her with the searchlight, winch her up, land on the roof of the Timone hospital in Marseille.",
    },
    start: { lat: 43.28973, lon: 5.40257, hdg: 170, date: "2026-10-26T20:30:00Z" },
    places: {
      person: { lat: 43.2172, lon: 5.4588, name: { fr: "la randonneuse", en: "the hiker" } },
      area: { lat: 43.2181, lon: 5.4565, name: { fr: "Sugiton", en: "Sugiton" } },
      home: { lat: 43.28973, lon: 5.40257, name: { fr: "la Timone", en: "the Timone" } },
    },
    person: { at: "person", on: "ground", to: "home", dark: true },
    pad: "home",
    steps: [
      GO_UP,
      {
        say: { fr: "Cap au sud-est : la calanque de Sugiton", en: "South-east: the calanque of Sugiton" },
        at: "area",
        until: (s) => s.dist < 350,
      },
      {
        say: {
          fr: "⇧F : le projecteur. Cherchez-la, elle a une petite lampe",
          en: "⇧F: the searchlight. Look for her, she has a small lamp",
        },
        at: "area",
        until: (s) => s.person !== "waiting",
      },
      ...HOIST,
      BRING("Posez-vous sur le toit de la Timone", "Land on the roof of the Timone"),
    ],
    marks: rescued(720, 1700),
  },
];
export const heliTaskOf = (id: string) => HELI_TASKS.find((x) => x.id === id) ?? null;

export type TaskEvent =
  | { kind: "step"; index: number; say: Text }
  | { kind: "done"; marks: number; parts: Record<string, number> }
  | { kind: "failed" };

/** A task flown: its step, how long its condition has held, what its marks read; a sample a frame. */
export class TaskRun {
  step = 0;
  held = 0;
  t = 0;
  state: "flown" | "done" | "failed" = "flown";
  result: { marks: number; parts: Record<string, number> } | null = null;
  /** the place kept: its error's square summed, its time; the turn made in this step [°] */
  private sq = 0;
  private sqT = 0;
  turn = 0;
  /** the most its load leant [°], the hardest touch, the slowest its rotor turned, how fast it slid as it came down, how far from its place
   *  it ended, its crate */
  lean = 0;
  touch = 0;
  nr = 1;
  slide = 0;
  end = 99;
  crate = 99;

  constructor(readonly task: HeliTask) {}
  get rms() {
    return this.sqT > 0 ? Math.sqrt(this.sq / this.sqT) : 99;
  }
  /** a step's own error noted (always true: written in its condition) */
  keep(x: number, dt: number) {
    this.sq += x * x * dt;
    this.sqT += dt;
    return true;
  }

  stepWith(s: TaskSample): TaskEvent[] {
    if (this.state !== "flown" || !(s.dt > 0)) return [];
    this.t += s.dt;
    if (s.lost || s.person === "lost") {
      this.state = "failed";
      return [{ kind: "failed" }];
    }
    this.turn += s.turned;
    if (s.hook || s.hoist) this.lean = Math.max(this.lean, s.lean);
    if (!s.onGround) {
      this.nr = Math.min(this.nr, s.nr);
      this.slide = s.speed;
    }
    // (each step's last figures: the last one's are kept)
    this.touch = s.touch;
    if (s.dist < Number.POSITIVE_INFINITY) this.end = s.dist;
    if (s.crate !== null) this.crate = s.crate;
    const S = this.task.steps[this.step]!;
    if (!S.until(s, this)) {
      this.held = 0;
      return [];
    }
    this.held += s.dt;
    if (this.held + 1e-9 < (S.hold ?? 0)) return [];
    this.step++;
    this.held = this.turn = 0;
    const next = this.task.steps[this.step];
    if (next) return [{ kind: "step", index: this.step, say: next.say }];
    this.state = "done";
    const parts = this.task.marks(this);
    this.result = { marks: Object.values(parts).reduce((a, b) => a + b, 0), parts };
    return [{ kind: "done", ...this.result }];
  }
}
