// The keys the game's words name (« Land again (F7) », a wheel's « ⇧P » under « Floats out », the hints' strip, a mission's list)
// against the keyboard that answers (input/keymap.ts): what each names, what that key does, whether the words say so. Static: the
// sources read as syntax, the tables as they are. Used by tests/named-keys.test.ts.

import ts from "typescript";
import { type KeyAction, type KeyBind, matchKey } from "../../src/input/keymap";

/** what a key does, said: an action's words in French and in English — of its own for the helicopters and the drone, whose keys
 *  the same actions work otherwise (main.ts heliKey, droneKey). Every action has its line: a new one is written here with its key. */
type Said = { is: RegExp; heli?: RegExp; drone?: RegExp };
const say = (is: RegExp, o: Omit<Said, "is"> = {}): Said => ({ is, ...o });
export const WORDS: Record<KeyAction, Said | Record<string, Said>> = {
  tools: say(/tools|outils/i),
  loadsDebug: say(/loads|chargement/i),
  scanner: say(/scan/i),
  obcConsole: say(/console|computer|ordinateur|linux|obc/i),
  gameMode: {
    ship: say(/ship|vaisseau|craft|appareil|fly|back|retour|aboard|bord|spectat/i),
    foot: say(/foot|pied|walk|march/i),
    free: say(/free|libre|spectat/i),
    photo: say(/photo/i),
  },
  atlas: say(/atlas/i),
  skyEvents: say(/sky|ciel|event|événement/i),
  pause: say(/pause|close|ferm|stop|arrêt|leave|quitt|menu|cancel|annul/i),
  quickSave: say(/save|sauvegard/i),
  quickLoad: say(/load|charg/i),
  held: say(/RCS|translat|throttle|gaz|lever|levier|climb|mont|descen|thrust|poussée|\b(up|down|plus|moins)\b/i),
  throttleFull: say(/full|plein|max|go.?around|remise|throttle|gaz/i),
  throttleCut: say(/cut|coup|throttle|gaz|idle|ralenti/i),
  precision: say(/precision|précision|fine/i),
  sas: say(/SAS|stab/i, { heli: /stead|stabilis|steady/i, drone: /alt hold|altitude|height|hauteur/i }),
  roll: say(/roll|roulis|wings/i),
  resetShipView: say(/reset|recent|ahead|devant|réinit/i),
  hold: {
    prograde: say(/prograde|along velocity|sens du vecteur/i),
    retrograde: say(/r[eé]trograde|opposite velocity|opposé/i),
    radialOut: say(/radial/i),
    radialIn: say(/radial/i),
    normal: say(/normal/i),
    antinormal: say(/normal/i),
    target: say(/target|cible/i),
  },
  orders: say(/order|ordre|patrouille|flight/i),
  designate: say(/designat|désign/i),
  pcdPortal: say(/portal|portail|PCD/i),
  pcdPage: say(/page|PCD/i),
  auto: {
    hover: say(/hover|hold position|station|position|sur place/i),
    circularize: say(/circulari[sz]|orbit/i),
    approach: say(/approach|approche/i),
    orbit: say(/orbit/i),
    land: say(/\bland|atterri|pos(er|é|e)|down|ILS/i),
    takeoff: say(/climb|take.?off|décoll|lift|T\/O/i, { drone: /arm/i }),
    dock: say(/dock|amarr|rendez/i),
    entry: say(/entry|rentrée|deorbit|désorbit|glide|plan[eé]|land|atterri/i),
  },
  map: say(/map|carte/i),
  mount: say(/back|view|vue|camera|caméra|cockpit|spectat/i),
  spectator: say(/spectat|libre|free/i),
  assist: say(/assist|autopilot|pilote auto/i),
  vessel: say(/craft|engin|appareil|vessel|vaisseau|model|modèle/i),
  pushback: say(/push|repouss|tug|tract/i),
  flightMode: say(/fl(y|own|ight)|plane|avion|fus[eé]e|rocket|next|suivant|law|loi/i, {
    heli: /aid|aide|help/i,
    drone: /mode|acro|horizon|angle/i,
  }),
  antigrav: say(/anti.?gravit|against gravity|pesanteur|contre la gravité/i, { heli: /searchlight|projecteur/i }),
  flaps: say(/flap|volet|chute/i, { heli: /hook|crochet|load|charge|crate|caisse/i }),
  airBrake: say(/air ?brake|speed ?brake|aérofrein/i, { heli: /float|flotteur/i }),
  jetSystem: {
    recover: say(/take it back|recover|stable|stabil|redress|tumbl|spin|rotation|stop|arrêt/i, {
      heli: /again|repos|start|départ|relaunch/i,
      drone: /relaunch|relanc|again|repos/i,
    }),
    ab: say(/afterburner|post.?combustion|A\/B|PC\b|\brev|inverseur/i),
    ap: say(/altitude|autopilot|pilote auto|\bAP|hold|tenir/i),
    athr: say(/autothr|auto-?(manette|poussée)|A\/THR/i),
    stovl: say(/STOVL|hover mode|autobrake|freinage auto|A\/BRK/i, { heli: /door|porte/i }),
    nav: say(/\bNAV|plan de vol|flight plan|the plan|le plan/i),
  },
  spaceSystem: {
    keep: say(/keep|station|hold|tenu|tenir|position/i),
    rcsMode: say(/RCS|translat/i),
    ringDown: say(/ring|anneau/i),
    ringUp: say(/ring|anneau/i),
  },
  route: say(/plan/i),
  combat: { weapon: say(/weapon|arme/i), cm: say(/flare|leurre|decoy|chaff/i), padlock: say(/padlock|head|tête/i) },
  cineShot: say(/shot|plan|director|réalisateur/i),
  gear: say(/gear|\btrain\b/i, { heli: /hoist|treuil|rescuer|sauveteur/i, drone: /turtle|tortue/i }),
  tars: say(/TARS|\bclear|remember|close|ferm|key|clé|write|speak|écri|parl|sign in|connect|deepgram/i),
  pathInView: say(/path|trajectoire|trajet/i),
  hudDensity: say(/HUD/i),
  hudKind: say(/HUD/i),
  missions: say(/mission|plan|computer|ordinateur/i),
  stopFlight: say(/controls|release|rend|take the controls|commandes|autopilot|manual|manuel|let all go|tout lâcher|stop|coupe/i),
  ack: say(/acknowledge|acquitt|alarm|fire|release|tir|larg|weapon|arme/i),
  leaveShip: say(/\bbord|aboard|leave|sortir|board|disembark|débarqu|out|quitt|embarqu/i),
  eject: say(/eject|éject/i),
  characterJump: say(/jump|saut/i),
  playPause: say(/pause|run|gun|canon|bursts|rafales/i),
  warp: say(/faster|slower|accélér|ralenti|time|temps|warp/i),
  realTime: say(/real|réel/i),
  toggleUi: say(/brings it back|hide|interface|masqu|cach/i),
  nextView: say(/view|vue/i),
  recentre: say(/recent|level|niveau/i),
  target: say(/radar|target|cible|lock|verrouill|select|sélectionn|choisi/i),
  png: say(/PNG|save|image/i),
  fullscreen: say(/full ?screen|plein écran/i),
  lookAt: say(/look|regard|lock|verrou|target|cible/i),
  telescope: say(/telescope|télescope|zoom/i),
  observe: say(/observ/i),
  autoOrbit: say(/orbit/i),
  dive: say(/dive|plongée|plong/i),
  journey: say(/journey|wormhole|trip|voyage|trou de ver/i),
  standOn: say(/tripod|trépied|ground|sol/i),
  fall: say(/fall|chute|gravity|gravité/i),
  shadowGuide: say(/shadow|ombre/i),
  voyage: say(/voyage|travel/i),
  voyageCine: say(/voyage|cinematic/i),
  constellations: say(/constellation|chart|sky|carte du ciel/i),
  grids: say(/grid|grille/i),
  jet: say(/jet/i),
  cinema: say(/liquid|cinema|cinéma|cinematic/i),
  ship: say(/ship|vaisseau|craft|appareil|ranger|fly|vol/i),
  nextMount: say(/attach|ranger|view|vue|ship/i),
  details: say(/detail|détail|readout/i),
  help: say(/sheet|help|aide|key|touche|raccourci|shortcut/i),
  stopCinematic: say(/stop|arrêt/i),
  quality: say(/quality|qualité|realtime|temps réel/i),
};

/** keys the page itself hears, no line of the keyboard's table: a held key's wheel, a field's, the free camera's and the walker's */
const OWN: Record<string, RegExp> = {
  Tab: /wheel|roue/i,
  // (the flight's Tab: main.ts's own — a tap the lock, with Shift the intercept)
  "⇧Tab": /intercep/i,
  "⇧M": /settings|réglages|lab/i,
  M: /settings|réglages/i,
  Enter: /ask|demand|send|envoy|launch|lanc|choose|choisi/i,
  Esc: /./,
  "'": /ù/,
  "⇞": /gimbal|nacelle|relever|\bup\b/i,
  "⇟": /gimbal|nacelle|baisser|\bdown\b/i,
  // (the photo drone's lever, the helicopter's collective, the walker's and the free camera's hands: held, by their letters)
  W: /ahead|avanc|forward|slower|walk|pitch|thrott|gaz|\bMIL\b/i,
  "⇧W": /AB\b|afterburner|post/i,
  S: /slower|ralent|back|recul/i,
  A: /turn|tourn|yaw|lacet/i,
  D: /turn|tour|yaw|lacet/i,
  Q: /left|gauche|roll|roulis|turn|tour/i,
  E: /right|droite|roll|roulis/i,
};

const NAMES: Record<string, [code: string, key: string]> = {
  "'": ["Quote", "'"],
  "=": ["Equal", "="],
  "−": ["Minus", "-"],
  "-": ["Minus", "-"],
  "[": ["BracketLeft", "["],
  "]": ["BracketRight", "]"],
  ",": ["Comma", ","],
  ".": ["Period", "."],
  "/": ["Slash", "/"],
  "\\": ["Backslash", "\\"],
  "²": ["Backquote", "`"],
  "`": ["Backquote", "`"],
  "⌫": ["Backspace", "Backspace"],
  Backspace: ["Backspace", "Backspace"],
  Tab: ["Tab", "Tab"],
  Space: ["Space", " "],
  Espace: ["Space", " "],
  Enter: ["Enter", "Enter"],
  Entrée: ["Enter", "Enter"],
  Esc: ["Escape", "Escape"],
  Échap: ["Escape", "Escape"],
  End: ["End", "End"],
  Fin: ["End", "End"],
  Caps: ["CapsLock", "CapsLock"],
  "Caps Lock": ["CapsLock", "CapsLock"],
  "↑": ["ArrowUp", "ArrowUp"],
  "↓": ["ArrowDown", "ArrowDown"],
  Alt: ["AltLeft", "Alt"],
  "⇧": ["ShiftLeft", "Shift"],
  Ctrl: ["ControlLeft", "Control"],
  "?": ["Slash", "?"],
  "⇞": ["PageUp", "PageUp"],
  "⇟": ["PageDown", "PageDown"],
};
/** a key's name (« ⇧P », « F7 », « ⌫ ») as the press it is; null: no key's name */
export function pressOf(name: string): { code: string; key: string; shiftKey: boolean } | null {
  const shiftKey = /^(⇧|Maj\+|Shift\+)./.test(name);
  const n = shiftKey ? name.replace(/^(⇧|Maj\+|Shift\+)\s*/, "") : name;
  if (/^[A-Z]$/.test(n)) return { code: `Key${n}`, key: n.toLowerCase(), shiftKey };
  if (/^\d$/.test(n)) return { code: `Digit${n}`, key: n, shiftKey };
  if (/^F\d{1,2}$/.test(n)) return { code: n, key: n, shiftKey };
  const k = NAMES[n];
  return k ? { code: k[0], key: k[1], shiftKey } : null;
}

export type Craft = "heli" | "drone" | null;
/** everything a key does: flying, in the free camera, on foot — flying alone, for words only a pilot reads */
export function actionsOf(name: string, flying = false): KeyBind[] {
  const e = pressOf(name);
  if (!e) return [];
  const all = [matchKey(e, true, false), ...(flying ? [] : [matchKey(e, false, false), matchKey(e, false, false, undefined, true)])];
  return [...new Set(all.filter((b) => b !== undefined))];
}
/** the words of an action (its argument's) for a craft; none: every craft's together */
const wordsOf = (b: KeyBind, craft: Craft): RegExp[] => {
  const w = WORDS[b.do];
  const s = (w.is instanceof RegExp ? w : (w as Record<string, Said>)[b.arg ?? ""]) as Said | undefined;
  if (!s) return [];
  // (« 1 – 7: holds »: the seven together)
  if (b.do === "hold") return [s.is, /\b(holds|maintiens)\b/i];
  if (craft) return [s[craft] ?? s.is];
  return [s.is, s.heli, s.drone].filter((r) => r !== undefined);
};

/** Whether the words `text` say what the key `name` does (on a craft, or on one of them). */
export function saysTrue(name: string, text: string, craft: Craft = null, flying = false): boolean {
  const own = name.replace("Échap", "Esc").replace("Entrée", "Enter");
  if (OWN[own]?.test(text)) return true;
  return actionsOf(name, flying).some((b) => wordsOf(b, craft).some((r) => r.test(text)));
}

// ------------------------------------------------------------------------------------ the names in the sources

const KEY = String.raw`(?:⇧|Maj\+|Shift\+)?(?:F\d{1,2}|[A-Z0-9]|⌫|Tab|Esc|Échap|Space|Espace|Enter|Entrée|End|Backspace|Ctrl|Caps Lock|Caps|['\[\]\\²=−])`;
export interface Named {
  key: string;
  /** the words it goes with */
  text: string;
  at: string;
}
/** a digit is a key's name among the holds, the autopilots, the qualities — else a value (« 0: off », « density (0, 1, 2) ») */
const DIGITS = [WORDS.hold, WORDS.auto].flatMap((w) => Object.values(w as Record<string, Said>).map((s) => s.is));
/** (« (5 s and 100 ft after the lift-off) »: a digit before its unit) */
const UNIT = /^(s|min|h|m|km|ft|nm|kt|kg|t|g|%|°)\s/i;
const isValue = (key: string, text: string) =>
  /^\d$/.test(key) && (/^(none|off|rigid|a hover)\b/.test(text) || !DIGITS.some((r) => r.test(text)));
/** no sentence: a shader's text, a colour, a game pad's buttons named as such */
const NO_WORDS = /@(group|binding|location|workgroup|compute|vertex|fragment)|\bvec\d|rgba?\(|game pad|LB RB/;
/** « … (G) », « … (U: the autopilot) », « ⇧9: the RCS… », « press F »: the keys a sentence names, each with its words */
export function keysIn(text: string, at = ""): Named[] {
  const out: Named[] = [];
  if (NO_WORDS.test(text)) return out;
  const before = (i: number) =>
    text
      .slice(0, i)
      .split(/[.;!?—]\s|\)\s*[,.·]?/)
      .at(-1) ?? "";
  const paren = new RegExp(String.raw`\(\s*(${KEY}(?:\s*(?:[·/,]|ou|or)\s*${KEY})*)\s*(?::\s*([^()]*)|—\s*([^()]*))?\)`, "g");
  for (const m of text.matchAll(paren)) {
    const names = m[1]!.split(/\s*(?:[·/,]|\bou\b|\bor\b)\s*/).filter(Boolean);
    // (its words: what follows the colon, else the clause before the bracket)
    const words = `${m[2] ?? m[3] ?? ""} ${before(m.index)}`;
    for (const key of names) if (!isValue(key, words)) out.push({ key, text: words, at });
  }
  // (« (F7 lands it) »: the key, then its verb)
  for (const m of text.matchAll(new RegExp(String.raw`\((${KEY})\s(?!ou\b|or\b)([a-zà-ÿ][^()]*)\)`, "g")))
    if (!/^[AI]$/.test(m[1]!) && !isValue(m[1]!, m[2]!) && !(/^\d$/.test(m[1]!) && UNIT.test(m[2]!)))
      out.push({ key: m[1]!, text: m[2]!, at });
  // (« (the autopilot: F7) »: the words, then the key)
  for (const m of text.matchAll(new RegExp(String.raw`\(([^()]*[a-zà-ÿ]) ?: (${KEY})\)`, "g")))
    if (/^\d$/.test(m[2]!) ? /autopilot|pilote auto/i.test(m[1]!) : true) out.push({ key: m[2]!, text: `${before(m.index)} ${m[1]!}`, at });
  // (« ⇧K takes you out », « ⇧T sets the tripod »)
  for (const m of text.matchAll(/(⇧(?:[A-Z\d]|F\d{1,2})) ([a-zà-ÿ][^,.;()⇧]*)/g))
    if (!/^(ou|or|et|and)\b/.test(m[2]!)) out.push({ key: m[1]!, text: m[2]!, at });
  const lead = new RegExp(String.raw`(?:^|[.—·]\s)(${KEY})\s?:\s([^.—]*)`, "g");
  for (const m of text.matchAll(lead)) if (/^(⇧|F\d)/.test(m[1]!)) out.push({ key: m[1]!, text: m[2]!, at });
  const press = new RegExp(String.raw`\b(?:[Pp]ress|[Hh]it|[Tt]ouche|[Aa]ppuyez sur|[Pp]ressez)\s(${KEY})(?![\wÀ-ÿ'’])([^.;]*)`, "g");
  for (const m of text.matchAll(press)) out.push({ key: m[1]!, text: `${text.slice(Math.max(0, m.index - 60), m.index)} ${m[2]!}`, at });
  // (one key named alone: the whole sentence is its words — « Autopilot: … — click to engage (') »)
  return out.length === 1 ? [{ ...out[0]!, text: `${out[0]!.text} ${text}` }] : out;
}

const literal = (n: ts.Node): string | null =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)
    ? n.text
    : ts.isTemplateExpression(n)
      ? n.head.text + n.templateSpans.map((s) => `${wordsUnder(s.expression)}${s.literal.text}`).join("")
      : null;
/** every string under a node, joined */
const wordsUnder = (n: ts.Node): string => {
  const out: string[] = [];
  const go = (x: ts.Node) => {
    const s = literal(x);
    if (s !== null) out.push(s);
    else ts.forEachChild(x, go);
  };
  go(n);
  return out.join(" ");
};

const SPEAKS = /\btf?\(|\bfr: /;
// (in a line with a string: `(G)`, `(9)` after a space — a call's bracket follows its name —, « : F7) », a wheel's `key:`)
const MAY_NAME = new RegExp(
  String.raw`["'\`].*(?:\s\(\s*${KEY}\s*[):·/,—a-zà-ÿ]|: ${KEY}\)|\b(?:[Pp]ress|[Hh]it|[Tt]ouche|[Aa]ppuyez sur|[Pp]ressez)\s${KEY})|⇧|\bkey: ["'\`]|\? "."`,
);
/** A source's named keys: in its sentences, and as the key of a labelled thing — `{ label, key }`, a call `f("floats", …, "⇧P")`. */
export function namedIn(file: string, source: string): Named[] {
  // (no word for the player — none in two languages —, or no key's name: not read as syntax, the slow part)
  if (!(SPEAKS.test(source) && MAY_NAME.test(source)) && !/wheel\.ts$/.test(file)) return [];
  const src = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const out: Named[] = [];
  const at = (n: ts.Node) => `${file}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const isKey = new RegExp(`^${KEY}$`);
  const visit = (n: ts.Node) => {
    const s = literal(n);
    // (« … (B) ou de porte-avions (C) »: the F-35's versions, no keys)
    if (s !== null && !/\(B\).*\(C\)/.test(s)) out.push(...keysIn(s, at(n)));
    if (ts.isObjectLiteralExpression(n)) {
      const prop = (k: string) =>
        n.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText(src) === k)?.initializer;
      const key = prop("key");
      const label = prop("label");
      const k = key && literal(key);
      if (label && k && isKey.test(k)) {
        const hint = prop("hint");
        out.push({ key: k, text: `${wordsUnder(label)} ${hint ? wordsUnder(hint) : ""}`, at: at(key) });
      }
    }
    // (a control's tooltip: `const key = /^Autopilot/.test(…) ? "'" : …`)
    if (ts.isConditionalExpression(n) && isKey.test(literal(n.whenTrue) ?? "") && /\/\^?[A-Z].*\.test\(/.test(n.condition.getText(src)))
      out.push({ key: literal(n.whenTrue)!, text: n.condition.getText(src), at: at(n) });
    if (ts.isCallExpression(n) && n.arguments.length >= 4 && /wheel\.ts$/.test(file)) {
      const i = n.arguments.findIndex((a, j) => j >= 2 && isKey.test(literal(a) ?? ""));
      if (i > 0) out.push({ key: literal(n.arguments[i]!)!, text: n.arguments.slice(0, i).map(wordsUnder).join(" "), at: at(n) });
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
  // (its words made elsewhere — a variable's —: nothing to hold them to)
  return out.filter((n) => /[A-Za-zÀ-ÿ]{2}/.test(n.text));
}

/** « P · G · ⇧P » with « hook · hoist · floats »: a strip's keys each with its words — as many of each: one to one, else together. */
export function paired(keys: string, text: string, at = ""): Named[] {
  const run = /^(\d) – (\d)$/.exec(keys);
  if (run) return Array.from({ length: Number(run[2]) - Number(run[1]) + 1 }, (_, i) => ({ key: `${Number(run[1]) + i}`, text, at }));
  const groups = keys.split(" · ").map((x) => x.trim());
  // (« W S · Q E », « [ ] »: two keys of one thing)
  const pairOf = (x: string) => (pressOf(x) ? [x] : x.split(" "));
  const w = text.split(" · ");
  const own = groups.length === w.length;
  return groups.flatMap((g, i) => pairOf(g).map((key) => ({ key, text: own ? w[i]! : text, at })));
}
