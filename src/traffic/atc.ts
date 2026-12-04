// The airport's radio (docs/PLAN-AEROPORT-AAA.md V10 — Sam, 26 Nov 2026: « les sons des radios, générés à partir des données »): the tower's
// and the crews' exchanges made from the real movements the airport view sees — each said once, in ICAO phraseology, in English as on
// the real frequencies; the callsigns in radiotelephony (« Delta two five three four », « Speedbird », a designator unknown spelled out),
// the runways and numbers digit by digit, « niner ».
//
// - An arrival: on final (a minute and a quarter out at most) its call — « Los Angeles Tower, Delta two five three four, three mile
//   final runway two four right » —, the clearance — « …, runway two four right, cleared to land » —, the read-back; rolled out, sent to
//   the ground and the good day.
// - A departure: lined up and waiting, ready — « …, holding short runway two five right, ready for departure » —, « line up and wait »,
//   the read-back; on its roll, « cleared for takeoff » and the read-back; climbing past 1 000 ft, sent to the departure controller.
// Pure: the movements in (its own names, figures and seconds to the event), the lines out — the caller says them (audio/voice.ts: the
// tower's voice, the crews' another, through the radio's band and squelch).
//
// In French too (Sam, 4 Dec 2026: « radio en français »): as on France's own frequencies, a French tower speaks French to a French
// crew (Air France, Transavia, HOP!, French bee, Corsair, an F- registration) and English to the others — `settings.atcRadio` "auto" —;
// "fr" every exchange in French, "en" every one in English. The French phraseology (DGAC's): « Air France douze trente-quatre, piste
// vingt-six gauche, autorisé atterrissage », « alignez-vous et attendez », « autorisé décollage », « contactez le Sol, au revoir »; the
// flight numbers by pairs, the runways as numbers (« zéro huit »), « nautiques ».

export interface AtcMove {
  id: string;
  /** its callsign as reported (« DAL2534 »), its registration */
  cs: string;
  reg: string;
  dep: boolean;
  gnd: boolean;
  /** the seconds to its touchdown or lift-off (< 0: since), its speed [m/s], its height over its wheels' rest [m] */
  eta: number;
  speed: number;
  over: number;
  /** its runway's name (« 24R ») */
  runway: string;
}

/** the radio's language: a line's, and the setting's choice */
export type AtcLang = "fr" | "en";
export type AtcRadio = "auto" | AtcLang;

export interface AtcLine {
  /** the tower or the crew */
  who: "tower" | "pilot";
  text: string;
  /** the movement it is about */
  id: string;
  /** the language it is said in (the voice that says it) */
  lang: AtcLang;
}

/** The radiotelephony callsigns of the designators met most (ICAO Doc 8585); others are spelled. */
const TELEPHONY: Record<string, string> = {
  AAL: "American",
  ACA: "Air Canada",
  AFR: "Air France",
  AIC: "Air India",
  ANA: "All Nippon",
  ASA: "Alaska",
  AUA: "Austrian",
  AVA: "Avianca",
  BAW: "Speedbird",
  BEL: "Beeline",
  CCA: "Air China",
  CES: "China Eastern",
  CKS: "Connie",
  CPA: "Cathay",
  CSN: "China Southern",
  DAL: "Delta",
  DLH: "Lufthansa",
  EIN: "Shamrock",
  EJA: "Execjet",
  ETD: "Etihad",
  EVA: "Eva",
  EZY: "Easy",
  FDX: "Fedex",
  FFT: "Frontier Flight",
  FIN: "Finnair",
  GTI: "Giant",
  HAL: "Hawaiian",
  IBE: "Iberia",
  JAL: "Japan Air",
  JBU: "Jetblue",
  JZA: "Jazz",
  KAL: "Korean Air",
  KLM: "KLM",
  NKS: "Spirit Wings",
  QFA: "Qantas",
  QTR: "Qatari",
  RYR: "Ryanair",
  SAS: "Scandinavian",
  SIA: "Singapore",
  SKW: "Skywest",
  SWA: "Southwest",
  SWR: "Swiss",
  TAP: "Air Portugal",
  THY: "Turkish",
  TSC: "Air Transat",
  UAE: "Emirates",
  UAL: "United",
  UPS: "U P S",
  VIR: "Virgin",
  VOI: "Volaris",
  VXP: "Avelo",
  WJA: "Westjet",
  ASH: "Air Shuttle",
  ENY: "Envoy",
  RPA: "Brickyard",
  EDV: "Endeavor",
  JIA: "Blue Streak",
  PDT: "Piedmont",
  AAY: "Allegiant",
  SCX: "Sun Country",
  TVF: "France Soleil",
  FBU: "Frenchbee",
  CRL: "Corsair",
  FPO: "French Post",
  TVS: "Skytravel",
  HOP: "Air Hop",
  EWG: "Eurowings",
  VLG: "Vueling",
};

const DIGIT = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "niner"];
const ALPHA: Record<string, string> = {
  A: "Alfa",
  B: "Bravo",
  C: "Charlie",
  D: "Delta",
  E: "Echo",
  F: "Foxtrot",
  G: "Golf",
  H: "Hotel",
  I: "India",
  J: "Juliett",
  K: "Kilo",
  L: "Lima",
  M: "Mike",
  N: "November",
  O: "Oscar",
  P: "Papa",
  Q: "Quebec",
  R: "Romeo",
  S: "Sierra",
  T: "Tango",
  U: "Uniform",
  V: "Victor",
  W: "Whiskey",
  X: "X-ray",
  Y: "Yankee",
  Z: "Zulu",
};

/** Each character spoken: digits one by one, letters by the phonetic alphabet. */
export function spell(s: string): string {
  return [...s.toUpperCase()]
    .map((ch) => (/\d/.test(ch) ? DIGIT[Number(ch)]! : (ALPHA[ch] ?? "")))
    .filter(Boolean)
    .join(" ");
}

/** A callsign in radiotelephony: its airline's name and its flight's digits (« DAL2534 » → « Delta two five three four »), else spelled. */
export function telephony(cs: string, reg = ""): string {
  const c = cs.trim().toUpperCase();
  const m = /^([A-Z]{3})(\d[0-9A-Z]*)$/.exec(c);
  if (m && TELEPHONY[m[1]!]) return `${TELEPHONY[m[1]!]} ${spell(m[2]!)}`;
  return spell(c && !/^0+$/.test(c) ? c : reg || c);
}

/** A runway's name spoken: « 24R » → « two four right ». */
export function runwaySpoken(r: string): string {
  const m = /^(\d{1,2})([LCR]?)$/.exec(r.trim().toUpperCase());
  if (!m) return spell(r);
  const side = { L: " left", C: " center", R: " right", "": "" }[m[2] as "L" | "C" | "R" | ""];
  return `${spell(m[1]!.padStart(2, "0"))}${side}`;
}

// ---- in French
const UNITS_FR = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"];
const TEENS_FR = ["dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS_FR = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

/** A number from 0 to 99 in French words (« 26 » → « vingt-six », « 71 » → « soixante et onze »). */
export function numberFr(n: number): string {
  if (n < 10) return UNITS_FR[n]!;
  if (n < 20) return TEENS_FR[n - 10]!;
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7 || t === 9) return `${TENS_FR[t]}${u === 1 && t === 7 ? " et " : "-"}${TEENS_FR[u]}`;
  if (u === 0) return t === 8 ? "quatre-vingts" : TENS_FR[t]!;
  return `${TENS_FR[t]}${u === 1 && t !== 8 ? " et " : "-"}${UNITS_FR[u]}`;
}

/** Figures in French by pairs, as French controllers say flight numbers (« 1234 » → « douze trente-quatre »; a pair led by a zero:
 *  « zéro huit »; an odd one first alone: « 117 » → « un dix-sept »); letters by the phonetic alphabet. */
export function spellFr(s: string): string {
  const out: string[] = [];
  for (const part of s.toUpperCase().match(/\d+|[A-Z]/g) ?? []) {
    if (/[A-Z]/.test(part)) {
      out.push(ALPHA[part] ?? part);
      continue;
    }
    let d = part;
    if (d.length % 2 === 1) {
      out.push(UNITS_FR[Number(d[0])]!);
      d = d.slice(1);
    }
    for (let i = 0; i < d.length; i += 2) {
      const pair = d.slice(i, i + 2);
      out.push(pair[0] === "0" ? `zéro ${UNITS_FR[Number(pair[1])]}` : numberFr(Number(pair)));
    }
  }
  return out.join(" ");
}

/** A callsign in French radiotelephony (« AFR1234 » → « Air France douze trente-quatre »), else spelled. */
export function telephonyFr(cs: string, reg = ""): string {
  const c = cs.trim().toUpperCase();
  const m = /^([A-Z]{3})(\d[0-9A-Z]*)$/.exec(c);
  if (m && TELEPHONY[m[1]!]) return `${TELEPHONY[m[1]!]} ${spellFr(m[2]!)}`;
  const r = c && !/^0+$/.test(c) ? c : reg || c;
  return [...r.replace(/-/g, "")]
    .map((ch) => (/\d/.test(ch) ? UNITS_FR[Number(ch)] : (ALPHA[ch] ?? "")))
    .filter(Boolean)
    .join(" ");
}

/** A runway's name in French: « 26L » → « vingt-six gauche », « 08 » → « zéro huit ». */
export function runwaySpokenFr(r: string): string {
  const m = /^(\d{1,2})([LCR]?)$/.exec(r.trim().toUpperCase());
  if (!m) return spellFr(r);
  const n = Number(m[1]);
  const side = { L: " gauche", C: " centre", R: " droite", "": "" }[m[2] as "L" | "C" | "R" | ""];
  return `${n < 10 ? `zéro ${UNITS_FR[n]}` : numberFr(n)}${side}`;
}

/** The French crews (their designators; an F- registration too): a French tower speaks French to them. */
const FRENCH_CREWS = new Set(["AFR", "HOP", "TVF", "FBU", "CRL", "FPO", "AIB", "SIM", "FWI"]);

/** A movement's crew is French: its operator's designator, else its registration (F-xxxx). */
export function frenchCrew(cs: string, reg = ""): boolean {
  const c = cs.trim().toUpperCase();
  if (FRENCH_CREWS.has(c.slice(0, 3)) && /^[A-Z]{3}\d/.test(c)) return true;
  return /^F-?[A-Z]{4}$/.test(reg.trim().toUpperCase()) || /^F[A-Z]{4}$/.test(c);
}

/** The language of the exchanges with a movement: the setting's choice; "auto" French at a French airfield (ICAO LF…) with a French
 *  crew, English otherwise (as on the real frequencies). */
export function atcLang(radio: AtcRadio, airfield: string, cs: string, reg = ""): AtcLang {
  if (radio !== "auto") return radio;
  return /^LF/i.test(airfield) && frenchCrew(cs, reg) ? "fr" : "en";
}

/** The tower's name from its airfield's (« Los Angeles International Airport » → « Los Angeles »). */
export function towerName(field: string): string {
  return (
    field
      .replace(/\b(International|Intl\.?|Regional|Municipal|Airport|Airfield|Aéroport|Aeropuerto|Flughafen|Aeroporto)\b/gi, "")
      .replace(/[-–—/(),]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || field
  );
}

/** The radio of one airport: what each movement has been told, the lines due now. */
export class AirportAtc {
  private told = new Map<string, Set<string>>();

  /** `airfield`: its ICAO code (a French one: « LF… »); `radio`: the setting's language (`settings.atcRadio`) */
  constructor(
    readonly tower: string,
    readonly airfield = "",
    readonly radio: AtcRadio = "en",
  ) {}

  /** The lines due from the movements now (each event once a movement). */
  step(moves: readonly AtcMove[]): AtcLine[] {
    const out: AtcLine[] = [];
    const T = `${this.tower} Tower`;
    for (const m of moves) {
      const done = this.told.get(m.id) ?? new Set<string>();
      this.told.set(m.id, done);
      const lang = atcLang(this.radio, this.airfield, m.cs, m.reg);
      const once = (ev: string, lines: [AtcLine["who"], string][]) => {
        if (done.has(ev)) return;
        done.add(ev);
        for (const [who, text] of lines) out.push({ who, text, id: m.id, lang });
      };
      if (lang === "fr") {
        this.stepFr(m, once);
        continue;
      }
      const cs = telephony(m.cs, m.reg);
      const rw = runwaySpoken(m.runway);
      if (!m.dep) {
        if (!m.gnd && m.eta <= 75 && m.eta > 12) {
          const miles = Math.max(1, Math.round((m.speed * m.eta) / 1852));
          once("final", [
            ["pilot", `${T}, ${cs}, ${spell(String(miles))} mile final runway ${rw}.`],
            ["tower", `${cs}, ${T}, runway ${rw}, cleared to land.`],
            ["pilot", `Cleared to land runway ${rw}, ${cs}.`],
          ]);
        }
        if (m.gnd && m.eta < -15 && m.speed < 35)
          once("vacate", [
            ["tower", `${cs}, turn off at the next available taxiway, contact Ground, good day.`],
            ["pilot", `Ground, ${cs}, good day.`],
          ]);
      } else {
        if (m.gnd && m.speed < 3 && m.eta > 20)
          once("lineup", [
            ["pilot", `${T}, ${cs}, holding short runway ${rw}, ready for departure.`],
            ["tower", `${cs}, runway ${rw}, line up and wait.`],
            ["pilot", `Line up and wait runway ${rw}, ${cs}.`],
          ]);
        if (m.gnd && (m.speed >= 3 || m.eta <= 20))
          once("takeoff", [
            ["tower", `${cs}, runway ${rw}, cleared for takeoff.`],
            ["pilot", `Cleared for takeoff runway ${rw}, ${cs}.`],
          ]);
        if (!m.gnd && m.over > 300)
          once("handoff", [
            ["tower", `${cs}, contact Departure, good day.`],
            ["pilot", `Departure, ${cs}, good day.`],
          ]);
      }
    }
    // (those gone from the movements: forgotten after a while — the map kept small)
    this.forget(moves);
    return out;
  }

  /** A movement's exchanges in French (the same events, the same moments as in English). */
  private stepFr(m: AtcMove, once: (ev: string, lines: [AtcLine["who"], string][]) => void) {
    const T = `${this.tower} Tour`;
    const cs = telephonyFr(m.cs, m.reg);
    const rw = runwaySpokenFr(m.runway);
    if (!m.dep) {
      if (!m.gnd && m.eta <= 75 && m.eta > 12) {
        const miles = Math.max(1, Math.round((m.speed * m.eta) / 1852));
        once("final", [
          ["pilot", `${T}, ${cs}, en finale ${numberFr(miles)} nautique${miles > 1 ? "s" : ""}, piste ${rw}.`],
          ["tower", `${cs}, piste ${rw}, autorisé atterrissage.`],
          ["pilot", `Autorisé atterrissage ${rw}, ${cs}.`],
        ]);
      }
      if (m.gnd && m.eta < -15 && m.speed < 35)
        once("vacate", [
          ["tower", `${cs}, dégagez à la prochaine, contactez le Sol, au revoir.`],
          ["pilot", `Avec le Sol, ${cs}, au revoir.`],
        ]);
    } else {
      if (m.gnd && m.speed < 3 && m.eta > 20)
        once("lineup", [
          ["pilot", `${T}, ${cs}, au point d'arrêt piste ${rw}, prêt au départ.`],
          ["tower", `${cs}, alignez-vous piste ${rw} et attendez.`],
          ["pilot", `On s'aligne et on attend ${rw}, ${cs}.`],
        ]);
      if (m.gnd && (m.speed >= 3 || m.eta <= 20))
        once("takeoff", [
          ["tower", `${cs}, piste ${rw}, autorisé décollage.`],
          ["pilot", `Autorisé décollage ${rw}, ${cs}.`],
        ]);
      if (!m.gnd && m.over > 300)
        once("handoff", [
          ["tower", `${cs}, contactez le Départ, au revoir.`],
          ["pilot", `Avec le Départ, ${cs}, au revoir.`],
        ]);
    }
  }

  private forget(moves: readonly AtcMove[]) {
    if (this.told.size > 400) {
      const keep = new Set(moves.map((m) => m.id));
      for (const k of this.told.keys()) if (!keep.has(k)) this.told.delete(k);
    }
  }
}
