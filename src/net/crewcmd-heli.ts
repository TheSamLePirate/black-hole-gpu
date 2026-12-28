// The orders a crew may give a helicopter (docs/PLAN-CREW-TOUS-APPAREILS.md L2): what its winchman, its co-pilot do — never its sticks nor its
// lever. Each is one of the helicopter's own actions (the wheel's, the keys', TARS's tool « helicopter »), carried out by
// ui/crew-exec-heli.ts. SI and degrees; part of crewcmd.ts's catalogue.
import type { ActSpec } from "./crewcmd";

const W = (fr: string, en: string) => ({ fr, en });
const pick = (words: Record<string, { fr: string; en: string }>, k: unknown) => words[String(k)] ?? W(String(k), String(k));
const NUM = (minimum: number, maximum: number) => ({ type: "number", minimum, maximum }) as const;

export const HELI_MODES_SAID: Record<string, { fr: string; en: string }> = {
  gtc: W("stationnaire tenu (GTC)", "hover held (GTC)"),
  att: W("assiette tenue (ATT)", "attitude held (ATT)"),
  sas: W("amorti (SAS)", "damped (SAS)"),
  off: W("aide coupée", "help off"),
};
/** where it flies itself */
export const HELI_FLIES: Record<string, { fr: string; en: string }> = {
  takeoff: W("décollage tout seul", "take-off by itself"),
  land: W("se poser ici", "land here"),
  home: W("retour au départ", "back to the start"),
  field: W("aérodrome le plus proche", "nearest airfield"),
  plan: W("plan de vol suivi", "flight plan flown"),
  ship: W("se poser sur le navire", "land on the ship"),
  recover: W("stabiliser", "steady"),
  stop: W("tout lâcher du pilote automatique", "autopilot let go"),
};
/** its hook and its hoist */
export const HELI_LINE: Record<string, { fr: string; en: string }> = {
  crate: W("caisse au crochet", "crate on the hook"),
  bucket: W("seau à eau au crochet", "water bucket on the hook"),
  drop: W("charge lâchée", "load let go"),
  out: W("sauveteur au treuil", "rescuer down on the hoist"),
  in: W("treuil remonté", "hoist reeled in"),
  stop: W("treuil arrêté", "hoist stopped"),
  cut: W("câble du treuil coupé", "hoist cable cut"),
};
const FLOATS: Record<string, { fr: string; en: string }> = {
  arm: W("flotteurs armés", "floats armed"),
  disarm: W("flotteurs désarmés", "floats disarmed"),
  out: W("flotteurs sortis", "floats out"),
};
const FIRE: Record<string, { fr: string; en: string }> = {
  cut: W("carburant et air coupés", "fuel and air cut"),
  open: W("carburant et air rouverts", "fuel and air open"),
  bottle: W("extincteur", "fire bottle"),
};
export const HELI_AXES = ["hdg", "ias", "alt", "vs", "crht"] as const;
export type HeliAxis = (typeof HELI_AXES)[number];
const AXIS: Record<HeliAxis, { fr: string; en: string }> = {
  hdg: W("cap", "heading"),
  ias: W("vitesse", "speed"),
  alt: W("altitude", "altitude"),
  vs: W("vario", "climb"),
  crht: W("hauteur sol", "height over the ground"),
};

const G = "heli" as const;
export const HELI_ACTS = {
  "heli.mode": {
    fam: G,
    params: { mode: { type: "string", enum: ["gtc", "att", "sas", "off"] } },
    required: ["mode"],
    say: (a) => pick(HELI_MODES_SAID, a.mode),
  },
  "heli.guard": {
    fam: G,
    params: { on: { type: "boolean" } },
    required: ["on"],
    say: (a) => (a.on ? W("protections engagées", "protections on") : W("protections coupées", "protections off")),
  },
  // (one axis at a time: a value held, or the axis let go)
  "heli.ap": {
    fam: G,
    params: {
      hdg: NUM(0, 360),
      ias: NUM(0, 80),
      alt: NUM(-500, 6500),
      vs: NUM(-15, 15),
      crht: NUM(3, 600),
      free: { type: "string", enum: HELI_AXES },
      now: { type: "boolean" },
    },
    say: (a, u) => {
      if (a.now) return W("tout tenir comme maintenant", "hold all as now");
      if (a.free) {
        const x = pick(AXIS, a.free);
        return W(`${x.fr} libre`, `${x.en} let go`);
      }
      const n = (k: HeliAxis) => Number(a[k]);
      const said = HELI_AXES.filter((k) => a[k] !== undefined).map((k) => {
        const v =
          k === "hdg"
            ? `${String(Math.round(n(k)) % 360).padStart(3, "0")}°`
            : k === "ias"
              ? (u?.fSpd(n(k)) ?? `${Math.round(n(k))} m/s`)
              : k === "vs"
                ? (u?.fVs(n(k)) ?? `${n(k).toFixed(1)} m/s`)
                : (u?.fAlt(n(k)) ?? `${Math.round(n(k))} m`);
        return W(`${AXIS[k].fr} ${v}`, `${AXIS[k].en} ${v}`);
      });
      return said.length ? W(said.map((x) => x.fr).join(", "), said.map((x) => x.en).join(", ")) : W("pilote automatique", "autopilot");
    },
  },
  "heli.fly": {
    fam: G,
    params: { to: { type: "string", enum: Object.keys(HELI_FLIES) } },
    required: ["to"],
    say: (a) => pick(HELI_FLIES, a.to),
  },
  "heli.go": {
    fam: G,
    params: { lat: NUM(-90, 90), lon: NUM(-180, 180), name: { type: "string", maxLength: 32 }, land: { type: "boolean" } },
    required: ["lat", "lon"],
    say: (a) => {
      const at = a.name ? String(a.name) : `${Number(a.lat).toFixed(3)}, ${Number(a.lon).toFixed(3)}`;
      return a.land ? W(`y aller et se poser : ${at}`, `go and land: ${at}`) : W(`y aller : ${at}`, `go to: ${at}`);
    },
  },
  "heli.tour": {
    fam: G,
    params: {
      r: NUM(30, 5000),
      left: { type: "boolean" },
      facing: { type: "boolean" },
      over: NUM(25, 3000),
      lat: NUM(-90, 90),
      lon: NUM(-180, 180),
      name: { type: "string", maxLength: 32 },
      off: { type: "boolean" },
    },
    say: (a, u) => {
      if (a.off) return W("tour arrêté", "turn stopped");
      const r = Number(a.r ?? (a.facing ? 60 : 400));
      const d = u?.fAlt(r) ?? `${Math.round(r)} m`;
      return a.facing ? W(`face au lieu, à ${d}`, `facing the place, ${d} off`) : W(`tour à ${d}`, `turn at ${d}`);
    },
  },
  "heli.line": {
    fam: G,
    params: { do: { type: "string", enum: Object.keys(HELI_LINE) } },
    required: ["do"],
    say: (a) => pick(HELI_LINE, a.do),
  },
  "heli.light": {
    fam: G,
    params: { on: { type: "boolean" } },
    required: ["on"],
    say: (a) => (a.on ? W("projecteur allumé", "searchlight on") : W("projecteur éteint", "searchlight off")),
  },
  "heli.doors": {
    fam: G,
    params: { open: { type: "boolean" } },
    required: ["open"],
    say: (a) => (a.open ? W("portes ouvertes", "doors open") : W("portes fermées", "doors shut")),
  },
  "heli.floats": {
    fam: G,
    params: { do: { type: "string", enum: Object.keys(FLOATS) } },
    required: ["do"],
    say: (a) => pick(FLOATS, a.do),
  },
  "heli.engine": {
    fam: G,
    params: { n: { ...NUM(1, 2), integer: true }, on: { type: "boolean" } },
    required: ["n", "on"],
    say: (a) => (a.on ? W(`turbine ${a.n} démarrée`, `engine ${a.n} started`) : W(`turbine ${a.n} coupée`, `engine ${a.n} shut down`)),
  },
  "heli.fire": {
    fam: G,
    params: { n: { ...NUM(1, 2), integer: true }, do: { type: "string", enum: Object.keys(FIRE) } },
    required: ["n", "do"],
    say: (a) => {
      const x = pick(FIRE, a.do);
      return W(`turbine ${a.n} : ${x.fr}`, `engine ${a.n}: ${x.en}`);
    },
  },
  // (a switch of its overhead panel, by its id — heli/systems.ts SWITCHES —, to a place)
  "heli.switch": {
    fam: G,
    params: { id: { type: "string", maxLength: 24 }, at: NUM(-1, 1060) },
    required: ["id", "at"],
    say: (a) => W(`interrupteur ${String(a.id)} : ${Number(a.at)}`, `switch ${String(a.id)}: ${Number(a.at)}`),
  },
  "heli.task": {
    fam: G,
    // (its title as the console shows it, for the word said of the order — as `school.start`'s)
    params: { id: { type: "string", maxLength: 24 }, name: { type: "string", maxLength: 80 } },
    required: ["id"],
    say: (a) => W(`exercice : ${String(a.name ?? a.id)}`, `exercise: ${String(a.name ?? a.id)}`),
  },
  "heli.taskStop": { fam: G, say: () => W("exercice quitté", "exercise left") },
  "heli.relaunch": { fam: G, say: () => W("reposé au départ", "set down at the start") },
  "heli.release": { fam: G, say: () => W("tout relâcher", "release all") },
} satisfies Record<string, ActSpec>;
