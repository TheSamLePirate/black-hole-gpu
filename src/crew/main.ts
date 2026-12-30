import { defaultCam3d, type Frame3d } from "./draw/view3d";
import type { MapFleetRow } from "./draw/fleet";
import { ecamAction } from "../a320/ecam-acts";
import { fieldByCode, runwaysEvents, setRunwaysBase } from "../world/runways";
import { mapState } from "./draw/geo";
import { type Approach, approachesForAsync, setApproachesBase } from "../world/approaches";
import { approachText } from "../world/approach-draw";
import { NetClient } from "../net/client";
import { serverError } from "./errors";
import { isCode, normCode } from "../net/proto";
import { serverUrl } from "../net/load";
import { store } from "../util/storage";
import { CrewModel, METRICS, relative, valueText } from "./model";
import { unitsOf } from "./units";
import { wgs84Inverse } from "../system/ellipsoid";
import { CrewRadio } from "./radio";
import { PressGate, steady, stepWhileHeld } from "./press";
import { bindTalk } from "./ptt";
import { CrewViews, viewName, type CrewView } from "./views";
import { dur } from "./draw/kit";
import { sensorWords } from "./draw/lvlh";
import { bodyName } from "./draw/names";
import { linkFor, Outbox, type Station, type StationId, STATIONS, stationOf } from "./station";
import { checklistOf } from "./checklists";
import { alertsShown } from "./alerts";
import { panelOf } from "./panel";
import { CraftParts, siteChanged } from "./craft/index";
import { type PanelHost, ToldDesk } from "./craft/host";
import { consoleFor, type PartId } from "./craft-table";
import { craftTiles, craftViews, type CrewProfile, profileNow, stripOf, type TileKey, viewIn } from "./profile";
import { type FlightPhase, phaseOf, phaseView, postViews } from "./post";
import { tileValue } from "./tile-value";
import { profileBadge, stationWhere } from "./badge";
import { CrewCommands } from "./commands";
import { CommandDeck } from "./command";
import { CrewActions, type Done } from "./actions";
import { A320_AUTOBRAKE, A320_FLAPS } from "../net/crewcmd-a320";
import { ACTS, type Act, AUTOS, autoWords, HOLDS, holdWords, MANEUVERS, maneuverWords } from "../net/crewcmd";
import type { Args } from "../ai/tool-schema";
import { applyStatic, L, lang, locale, Lp, onLang, setLang } from "./lang";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** nothing is drawn again under a finger: put off until its click is given (press.ts) */
const press = new PressGate(() => refresh(), document);
const button = (text: string, action: () => void, id?: string) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  if (id) b.id = id;
  b.addEventListener("click", action);
  return b;
};
const el = (tag: string, text = "", cls = "") => {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
};
const lobby = $<HTMLDialogElement>("lobby");
const pilot = $<HTMLSelectElement>("pilot"),
  talk = $<HTMLButtonElement>("talk"),
  toggle = $<HTMLInputElement>("toggle-talk");
const name = $<HTMLInputElement>("name"),
  code = $<HTMLInputElement>("code"),
  password = $<HTMLInputElement>("password");
// One identity per document, kept by NetClient on reconnect. Even duplicated tabs stay independent.
const device = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
const net = new NetClient({
  url: serverUrl(),
  build: "crew-v1",
  id: { device: `crew:${device}`, name: store.get("kerr.crew.name") || L("Équipage", "Crew"), colour: "#89dce5" },
});
const model = new CrewModel(net);
/** the station chosen at the lobby (PLAN-VAISSEAUX K5): aboard, live; on the ground, the light's time late */
let station: Station = stationOf(store.get("kerr.crew.station"));
model.linkFor = (link, accepted) => linkFor(station, link, accepted);
/** the pilots asked to take this screen aboard, their answer (AUDIT-CREW priority 6: aboard on the pilot's agreement) */
const aboardAsked = new Map<number, "asked" | "yes" | "no">();
const outbox = new Outbox();
const views = new CrewViews($<HTMLCanvasElement>("instruments"), model);
const radio = new CrewRadio(net, () => syncRadio());
// (the CAPCOM's Quindar tones, on the radio — in the voice it sends: everyone hears them — AUDIT-CREW priority 6)
radio.quindar = () => station.id === "capcom";
// (a pilot behind the wormhole, this screen on the ground: his voice cut, as his text — never delayed)
radio.cut = (slot) => net.room?.members.find((m) => m.slot === slot)?.role === "pilot" && model.linkOf(slot).cut;
const actions = new CrewActions(net, model, () => unitsOf(views.units));
// (the game's commands — W10, « tout sauf le manche »: each tool of the pilot's game a crew may run, its form from its schema)
const commands = new CrewCommands(net, model, actions);
// (the « Commande » view — W10, Sam: « chaque fonction de la roue, réglage avions, flotte, dans des super UI AAA »: over the view's stage)
const deck = new CommandDeck(net, model, actions, commands, () => unitsOf(views.units));
document.querySelector(".workspace > .stage")?.append(deck.root);
actions.onChange(() => {
  board();
  views.request();
});
let noticeTimer: ReturnType<typeof setTimeout>;
const notice = (s: string) => {
  $("notice").textContent = s;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    $("notice").textContent = "";
  }, 4000);
};
let rosterKey = "";
let pilotKey = "";
let busy = false;
let painted = "";
views.units = store.get("kerr.crew.units") === "imperial" ? "imperial" : "metric";
const initialParams = new URLSearchParams(location.hash.slice(1));
name.value = store.get("kerr.crew.name") || net.o.id.name;
// the lobby's stations: aboard, on the ground
function stationsList() {
  const sel = $<HTMLSelectElement>("station");
  const keep = sel.value || station.id;
  sel.replaceChildren();
  for (const [place, title] of [
    ["aboard", L("À bord", "Aboard")],
    ["ground", L("Au sol — contrôle de mission", "On the ground — mission control")],
  ] as const) {
    const g = document.createElement("optgroup");
    g.label = title;
    for (const st of STATIONS.filter((x) => x.place === place)) {
      const o = document.createElement("option");
      o.value = st.id;
      o.textContent = st.place === "ground" ? `${st.call} — ${Lp(st.title)}` : Lp(st.title);
      o.selected = st.id === keep;
      g.append(o);
    }
    sel.append(g);
  }
  $("station-role").textContent = Lp(stationOf(sel.value).role);
}
$<HTMLSelectElement>("station").addEventListener("change", () => {
  $("station-role").textContent = Lp(stationOf($<HTMLSelectElement>("station").value).role);
});
stationsList();
code.value = normCode(initialParams.get("join") ?? "");
code.addEventListener("input", () => {
  code.value = normCode(code.value).slice(0, 6);
});

function syncRadio() {
  talk.disabled = !radio.gate.ready || !radio.gate.online;
  talk.setAttribute("aria-pressed", String(radio.gate.active));
  $("talk-label").textContent = radio.gate.active
    ? L("TRANSMISSION · vous parlez", "TRANSMITTING · you are talking")
    : toggle.checked
      ? L("Toucher pour parler", "Tap to talk")
      : L("Maintenir pour parler", "Hold to talk");
  $("microphone").textContent = radio.requesting
    ? L("Annuler le micro", "Cancel the mic")
    : radio.gate.ready
      ? L("Couper le micro", "Turn the mic off")
      : L("Activer le micro", "Turn the mic on");
  $("microphone").setAttribute("aria-pressed", String(radio.gate.ready));
  $("listen").setAttribute("aria-pressed", String(radio.listening));
  $("listen").textContent = radio.listening ? L("Écoute activée", "Listening") : L("Écouter", "Listen");
  $("radio-status").textContent =
    radio.error ||
    (!net.room
      ? L("Rejoignez une salle pour communiquer.", "Join a room to talk.")
      : !net.mesh
        ? L(
            "WebRTC indisponible : instruments accessibles, voix indisponible.",
            "WebRTC unavailable: instruments available, voice unavailable.",
          )
        : radio.gate.active
          ? L("Votre microphone est transmis à la salle.", "Your microphone is sent to the room.")
          : radio.gate.ready
            ? L("Micro prêt · émission uniquement sur votre commande.", "Mic ready · transmitting only on your command.")
            : L("Écoute seule · activez le micro pour transmettre.", "Listening only · turn the mic on to transmit."));
}
bindTalk(talk, radio.gate, () => toggle.checked);
toggle.addEventListener("change", () => {
  radio.gate.cancel();
  syncRadio();
});
$("listen").addEventListener("click", () => {
  if (net.room) void radio.listen();
  else notice(L("Rejoignez d’abord une salle.", "Join a room first."));
});
$("microphone").addEventListener("click", () => {
  if (radio.gate.ready || radio.requesting) radio.disableMic();
  else if (net.room) void radio.enableMic();
  else notice(L("Rejoignez d’abord une salle.", "Join a room first."));
});

async function join(roomCode: string, displayName: string, pass = "") {
  if (busy) return;
  const normal = normCode(roomCode);
  if (!isCode(normal)) {
    $("join-error").textContent = L("Saisissez les six caractères du code de la salle.", "Type the room code's six characters.");
    return;
  }
  busy = true;
  $<HTMLButtonElement>("join").disabled = true;
  $("join-error").textContent = L("Connexion…", "Connecting…");
  try {
    if (net.room) {
      radio.stop();
      net.leave();
    }
    // (the station: its call after the name, in the room — FIDO, CAPCOM…)
    station = stationOf($<HTMLSelectElement>("station").value);
    store.set("kerr.crew.station", station.id);
    const bare = displayName.trim().slice(0, 16) || L("Équipage", "Crew");
    net.profile(`${bare} · ${station.call}`, "#89dce5");
    await net.join(normal, "instruments", pass || undefined);
    store.set("kerr.crew.name", bare);
    const params = new URLSearchParams({ join: normal });
    if (initialParams.has("server")) params.set("server", initialParams.get("server")!);
    history.replaceState(null, "", `#${params}`);
    lobby.close();
    rosterKey = "";
    pilotKey = "";
    // (CK1 — another post: its views rebuilt, its phase seen afresh)
    craftKey = "#";
    lastPhase = null;
    refresh();
    // (a spacecraft followed: the station's own view)
    if (profile === "space") setView(station.view);
  } catch (error) {
    const key = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    $("join-error").textContent =
      serverError(key) ?? L("Connexion impossible. Vérifiez le réseau et réessayez.", "Cannot connect. Check the network and try again.");
    if (!net.room) net.close();
  } finally {
    busy = false;
    $<HTMLButtonElement>("join").disabled = false;
  }
}
$("join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  void join(code.value, name.value, password.value);
});
const showLobby = () => {
  radio.gate.cancel();
  $("leave").hidden = !net.room;
  $("close-lobby").hidden = !net.room;
  $("join-error").textContent = "";
  if (!lobby.open) lobby.showModal();
};
$("room-button").addEventListener("click", showLobby);
$("close-lobby").addEventListener("click", () => lobby.close());
$("leave").addEventListener("click", () => {
  radio.stop();
  net.close();
  password.value = "";
  history.replaceState(null, "", location.pathname);
  showLobby();
  refresh();
});
lobby.addEventListener("cancel", (e) => {
  if (!net.room) e.preventDefault();
});
net.on("status", () => refresh());
net.on("room", () => {
  rosterKey = "";
  pilotKey = "";
});
// (by its code, in the console's language — audit NET-32: the server's English text was shown as it came, « The room was deleted »
// on a French console)
net.on("error", ({ code, msg }) => notice(serverError(code) ?? msg));
net.on("roster", () => {
  rosterKey = "";
  refresh();
});

function select(slot: number) {
  model.selected = slot;
  views.paused = false;
  views.reset();
  pilotKey = "";
  refresh();
}
pilot.addEventListener("change", () => select(Number(pilot.value)));
// (the controls handed over — N3: the console follows the craft, flown now by the one who took them — RD1)
model.handedTo = (slot) => {
  const who = net.room?.members.find((m) => m.slot === slot)?.name ?? "?";
  notice(L(`Les commandes passent à ${who} : la console suit le vaisseau`, `The controls go to ${who}: the console follows the craft`));
  select(slot);
};
views.onSelect = select;
const showCrew = (show: boolean) => {
  $("crew-panel").classList.toggle("open", show);
  $("crew-button").setAttribute("aria-expanded", String(show));
};
$("crew-button").addEventListener("click", () => showCrew(!$("crew-panel").classList.contains("open")));
$("close-crew").addEventListener("click", () => showCrew(false));

function selectControl<T extends string>(items: [T, string][], current: T, title: string, change: (v: T) => void) {
  const s = document.createElement("select");
  s.setAttribute("aria-label", title);
  for (const [value, text] of items) {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    s.append(o);
  }
  s.value = current;
  s.addEventListener("change", () => change(s.value as T));
  return s;
}
function segmented<T extends string>(items: [T, string][], current: T, title: string, change: (v: T) => void) {
  const g = el("div", "", "seg");
  g.setAttribute("role", "group");
  g.setAttribute("aria-label", title);
  for (const [value, text] of items) {
    const b = button(text, () => {
      for (const o of g.querySelectorAll("button")) o.setAttribute("aria-pressed", String(o === b));
      change(value);
    });
    b.setAttribute("aria-pressed", String(value === current));
    g.append(b);
  }
  return g;
}
const NOTES: Record<CrewView, [string, string]> = {
  air: [
    "Radar et carte côte à côte · l’objectif, les armes, les alertes · toucher un panneau pour l’ouvrir",
    "Radar and map side by side · the objective, the weapons, the alerts · tap a panel to open it",
  ],
  sdash: [
    "L’orbite, l’attitude, l’ordinateur de vol · toucher un panneau pour l’ouvrir",
    "The orbit, the attitude, the flight computer · tap a panel to open it",
  ],
  orbit: [
    "L’orbite vue de dessus de son plan · périapside en haut · les poussées du plan en magenta",
    "The orbit seen from above its plane · periapsis up · the plan's burns in magenta",
  ],
  system: [
    "Glisser pour tourner · pincer pour zoomer · la prédiction à faire défiler",
    "Drag to turn · pinch to zoom · scroll the prediction",
  ],
  navball: [
    "L’attitude contre l’orbite · marqueurs prograde, normal, radial, nœud",
    "The attitude against the orbit · prograde, normal, radial, node markers",
  ],
  dock: [
    "Le couloir d’approche de côté, le réticule de face · limites de vitesse et d’alignement",
    "The approach corridor from the side, the sight head-on · speed and alignment limits",
  ],
  budget: ["Le Δv des ergols contre les poussées du plan · la marge", "The propellant's Δv against the plan's burns · the margin"],
  eecom: ["Énergie, oxygène, épurateurs · les pannes et leurs checklists", "Power, oxygen, scrubbers · the failures and their checklists"],
  timeline: ["Le temps de mission · les événements des heures à venir", "The mission time · the events of the hours ahead"],
  rel: ["Les deux horloges : dτ/dt, γ, le temps écoulé sur Terre", "The two clocks: dτ/dt, γ, the time gone by on Earth"],
  ground: [
    "Le corps survolé : la trace au sol, le point d’atterrissage, la nuit",
    "The body flown over: the ground track, the landing point, the night",
  ],
  descent: [
    "La hauteur, les vitesses, le stationnaire, le point d’atterrissage et sa portée",
    "The height, the speeds, the hover, the landing point and its reach",
  ],
  dash: ["Toucher un panneau pour l’ouvrir · pincer pour la portée", "Tap a panel to open it · pinch for the range"],
  pfd: [
    "Horizon, rubans vitesse et altitude, cap, modes du pilote automatique",
    "Horizon, speed and altitude tapes, heading, autopilot modes",
  ],
  nd: [
    "Pincer pour la portée · toucher un joueur, un contact ou un terrain (son approche)",
    "Pinch for the range · tap a player, a contact or an airfield (its approach)",
  ],
  approach: [
    "L'approche choisie ou volée, comme une carte d'approche : vue en plan, repères, profil",
    "The approach chosen or flown, as an approach chart: plan view, fixes, profile",
  ],
  map: ["Glisser pour déplacer · pincer pour zoomer · toucher un joueur", "Drag to move · pinch to zoom · tap a player"],
  globe: ["Glisser pour tourner · pincer pour zoomer", "Drag to turn · pinch to zoom"],
  hover: [
    "La dérive au sol, ce qui pend dessous, la hauteur et le câble · le nez de l’appareil en haut",
    "The drift over the ground, what hangs below, the height and the cable · the craft's nose up",
  ],
  guide: [
    "Ce que fait le pilote automatique : sa phase, ses chiffres, la trajectoire idéale et la vraie",
    "What the autopilot does: its phase, its figures, the best path and the one flown",
  ],
  launch: [
    "Le compte, le pas de tir, la montée et les abandons encore possibles",
    "The count, the pad, the climb and the aborts still possible",
  ],
  school: [
    "L’exercice en cours : ce qui est demandé, les objectifs, le temps · ceux de cet appareil, à lancer d’ici",
    "The exercise under way: what is asked, its objectives, its time · this craft’s own, begun from here",
  ],
  entry: ["La désorbitation, la rentrée, l’énergie jusqu’à la piste", "The deorbit, the entry, the energy down to the runway"],
  arm: ["Le bras dans la soute, Hubble, la télévision", "The arm in the bay, Hubble, the television"],
  osd: [
    "Ce que voit le pilote du drone : horizon, batterie, retour, course",
    "What the drone's pilot sees: horizon, battery, way home, race",
  ],
  walk: ["Où il marche, et où l’attend son appareil", "Where he walks, and where his craft waits"],
  radar: [
    "Pincer pour la portée · toucher un contact, ou un terrain (son approche)",
    "Pinch for the range · tap a contact, or an airfield (its approach)",
  ],
  schematic: ["Glisser pour faire défiler les systèmes", "Drag to scroll the systems"],
  plan: ["Profil vertical et branches · glisser pour faire défiler", "Vertical profile and legs · drag to scroll"],
  telemetry: [
    "Glisser pour lire une mesure · historique reçu sur cet écran",
    "Drag to read a measure · the history received on this screen",
  ],
  obc: [
    "Ordinateur de bord Linux embarqué · terminal en direct et scripts avioniques",
    "Embedded Linux On-Board Computer · live terminal and avionics scripts",
  ],
  v3d: [
    "L’avion à son attitude, la flotte autour, l’approche de côté · glisser pour tourner, pincer pour zoomer",
    "The craft at its attitude, the fleet about it, the approach from the side · drag to turn, pinch to zoom",
  ],
  command: [
    "Tout ce que le pilote peut faire, sauf piloter · roue, flotte, réglages, outils",
    "Anything the pilot can do but fly · wheel, fleet, settings, tools",
  ],
};
function rangeControl() {
  const range = document.createElement("input");
  range.type = "number";
  range.id = "range";
  range.min = "0.5";
  range.max = "20000";
  range.step = "1";
  range.value = String(Math.round((views.range / 1000) * 10) / 10);
  range.setAttribute("aria-label", L("Portée en kilomètres", "Range in kilometres"));
  range.addEventListener("change", () => {
    const v = range.valueAsNumber;
    if (Number.isFinite(v)) views.range = Math.max(500, Math.min(2e7, v * 1000));
    views.request();
  });
  const label = el("label", "km");
  label.prepend(range);
  return label;
}
function controls() {
  const bar = $("view-controls");
  bar.replaceChildren();
  const v = views.view;
  if (v === "v3d") {
    // (CK6) the 3D view's framing — the craft's attitude, the formation, the approach from its side —, and the camera set back
    bar.append(
      segmented<Frame3d>(
        [
          ["attitude", L("Attitude", "Attitude")],
          ["formation", L("Formation", "Formation")],
          ["approach", L("Approche", "Approach")],
        ],
        views.cam3d.frame,
        L("Cadrage", "Framing"),
        (f) => {
          // (the approach: level, square to the final — a profile; the others from behind and above)
          views.cam3d = {
            ...defaultCam3d(),
            frame: f,
            yaw: f === "approach" ? 0 : 0.5,
            pitch: f === "approach" ? 0 : f === "attitude" ? 0.25 : 0.35,
          };
          views.request();
        },
      ),
    );
  } else if (v === "system") {
    // the system map (PLAN-VAISSEAUX K3): its centre, its scale, the views from above and edge-on, the prediction
    const M = views.map3d;
    bar.append(
      segmented(
        [
          ["body", L("Corps", "Body")],
          ["craft", L("Vaisseau", "Craft")],
          ["sun", L("Soleil", "Sun")],
        ],
        M.focus,
        L("Centre de la carte", "The map's centre"),
        (o) => {
          M.focus = o;
          M.cam.zoom = 1;
          views.request();
        },
      ),
      segmented(
        [
          ["true", L("Vraie", "True")],
          ["log", "Log"],
        ],
        M.cam.log ? "log" : "true",
        L("Échelle", "Scale"),
        (o) => {
          M.cam.log = o === "log";
          views.request();
        },
      ),
      button(
        L("Dessus", "Top"),
        () => {
          M.cam.pitch = 1.55;
          views.request();
        },
        "map-top",
      ),
      button(
        L("Profil", "Edge-on"),
        () => {
          M.cam.pitch = 0.02;
          views.request();
        },
        "map-edge",
      ),
    );
    const ahead = document.createElement("input");
    ahead.type = "range";
    ahead.id = "map-ahead";
    ahead.min = "0";
    ahead.max = "1000";
    ahead.value = "0";
    ahead.setAttribute("aria-label", L("Prédiction : temps à venir", "Prediction: time ahead"));
    ahead.addEventListener("input", () => {
      // (the slider's end: the longest path received, six hours at least — squared for a fine start)
      const span = Math.max(views.mapSpan, 6 * 3600);
      M.ahead = span * (Number(ahead.value) / 1000) ** 2;
      views.request();
    });
    bar.append(ahead);
  } else if (v === "map" || v === "globe") {
    bar.append(button(L("Centrer", "Centre"), () => views.reset(), "recenter"));
    const pan = document.createElement("details");
    pan.className = "pan-controls";
    pan.append(el("summary", L("Déplacer", "Move")));
    const directions = el("div");
    for (const [label, east, north] of [
      [L("← Ouest", "← West"), -1, 0],
      [L("↑ Nord", "↑ North"), 0, 1],
      [L("↓ Sud", "↓ South"), 0, -1],
      [L("Est →", "East →"), 1, 0],
    ] as const)
      directions.append(button(label, () => views.pan(east, north)));
    pan.append(directions);
    bar.append(pan);
  } else if (v === "radar" || v === "nd" || v === "dash") {
    bar.append(rangeControl());
    if (v !== "dash")
      bar.append(
        segmented(
          [
            ["heading", L("Cap", "Heading")],
            ["north", L("Nord", "North")],
          ],
          views.north ? "north" : "heading",
          "Orientation",
          (o) => {
            views.north = o === "north";
            views.request();
          },
        ),
      );
    bar.append(
      segmented(
        [
          ["players", L("Partagé", "Shared")],
          ["sensor", L("Capteur", "Sensor")],
        ],
        views.sensor ? "sensor" : "players",
        L("Source radar", "Radar source"),
        (o) => {
          views.sensor = o === "sensor";
          views.request();
        },
      ),
      // (the tracks' trails — PLAN-RADAR-AAA RD7 —: kept on this console)
      segmented(
        [
          ["off", L("Sans traînée", "No trails")],
          ["short", "30 s"],
          ["long", "3 min"],
        ],
        views.trails,
        L("Traînées", "Trails"),
        (o) => {
          views.trails = o as "off" | "short" | "long";
          try {
            localStorage.setItem("crew.trails", views.trails);
          } catch {}
          views.request();
        },
      ),
      button(L("Ajuster", "Fit"), () => {
        views.fit();
        controls();
      }),
    );
    const contacts = document.createElement("details");
    contacts.className = "pan-controls";
    contacts.append(el("summary", "Contacts"));
    const list = el("div");
    list.id = "contact-list";
    contacts.append(list);
    bar.append(contacts);
  } else if (v === "plan") {
    // the flight plan edited (PLAN-CREW-ACTIONS A2): a place added by its name, the cruise, the procedures, cleared
    const u = unitsOf(views.units);
    const add = el("form", "", "plan-add");
    const q = document.createElement("input");
    q.type = "search";
    q.id = "plan-query";
    q.placeholder = L("OACI, terrain ou lieu", "ICAO, airfield or place");
    q.setAttribute("aria-label", L("Point à ajouter au plan", "Waypoint to add to the plan"));
    q.autocomplete = "off";
    const go = actButton(
      L("Ajouter", "Add"),
      "nav.add",
      () => ({ query: q.value.trim().slice(0, 40) }),
      "plan-add",
      (ok) => {
        if (ok) q.value = "";
      },
    );
    go.type = "submit";
    add.append(q, go);
    add.addEventListener("submit", (e) => e.preventDefault());
    const cruise = document.createElement("details");
    cruise.className = "pan-controls";
    cruise.append(el("summary", L("Croisière", "Cruise")));
    const nav = snapNow()?.nav;
    const [altBox, altVal] = numberField(L("Niveau", "Level"), nav?.cruiseAlt, u.alt, u.altName.toLowerCase());
    const [spdBox, spdVal] = numberField(L("Vitesse", "Speed"), nav?.cruiseSpd, u.spd, u.spdName.toLowerCase());
    const body = el("div", "", "cruise-box");
    body.append(
      altBox,
      spdBox,
      actButton(L("Appliquer", "Apply"), "nav.cruise", () => ({
        ...(Number.isFinite(altVal()) ? { alt: Math.round(altVal()) } : {}),
        ...(Number.isFinite(spdVal()) ? { spd: Math.round(spdVal()) } : {}),
      })),
    );
    cruise.append(body);
    // (cleared only on a second press within 3 s)
    const clear = button(
      L("Vider", "Clear"),
      () => {
        if (clear.dataset.armed) {
          delete clear.dataset.armed;
          clear.textContent = L("Vider", "Clear");
          void fire(clear, "nav.clear", {});
        } else {
          clear.dataset.armed = "1";
          clear.textContent = L("Confirmer ?", "Confirm?");
          setTimeout(() => {
            delete clear.dataset.armed;
            clear.textContent = L("Vider", "Clear");
          }, 3000);
        }
      },
      "plan-clear",
    );
    clear.dataset.act = "nav.clear";
    bar.append(add, cruise, actButton(L("Procédures", "Procedures"), "nav.procedures", {}, "plan-procedures"), clear);
  } else if (v === "schematic" && profile !== "jet") {
    // (a helicopter, a drone: no gear, no flap, no brake of an aeroplane's — an alarm is silenced where it shows, over the views)
  } else if (v === "schematic") {
    // the configuration (PLAN-CREW-ACTIONS A1): what a copilot sets — every switch lit as the pilot's craft is
    const sys = () => snapNow()?.sys;
    bar.append(
      actGroup(L("Train", "Gear"), [
        [L("Rentré", "Up"), "cfg.gear", { down: false }, () => sys()?.gearDown === false],
        [L("Sorti", "Down"), "cfg.gear", { down: true }, () => !!sys()?.gearDown],
      ]),
    );
    // (the A320's pedestal: its own notches — crewcmd-a320.ts)
    const A = () => snapNow()?.a32;
    if (snapNow()?.craft?.id === "a320") {
      bar.append(
        actGroup(
          L("Volets", "Flaps"),
          A320_FLAPS.map((n, k) => [n, "a32.flaps", { lever: k }, () => A()?.flaps === k]),
        ),
        actGroup(L("Aérofreins", "Speed brake"), [
          ["0", "a32.speedBrake", { pos: 0 }, () => A()?.brake === 0],
          ["½", "a32.speedBrake", { pos: 0.5 }, () => A()?.brake === 0.5],
          [L("Pleins", "Full"), "a32.speedBrake", { pos: 1 }, () => A()?.brake === 1],
        ]),
        actGroup(L("Spoilers sol", "Ground spoilers"), [
          [L("Armés", "Armed"), "a32.spoilers", { arm: true }, () => A()?.armed === true],
          [L("Non", "Off"), "a32.spoilers", { arm: false }, () => A()?.armed === false],
        ]),
        actGroup(
          L("Autofrein", "Autobrake"),
          A320_AUTOBRAKE.map((n, k) => [n, "a32.autobrake", { at: k }, () => A()?.auto === k]),
        ),
        actGroup(L("Frein de parc", "Parking brake"), [
          [L("Serré", "Set"), "a32.park", { on: true }, () => A()?.park === true],
          [L("Non", "Off"), "a32.park", { on: false }, () => A()?.park === false],
        ]),
        actGroup(L("Inverseurs", "Reversers"), [
          [L("Déployés", "Out"), "a32.reverse", { on: true }, () => A()?.reverse === true],
          [L("Rentrés", "In"), "a32.reverse", { on: false }, () => A()?.reverse === false],
        ]),
      );
      return void noteOf(v);
    }
    bar.append(
      actGroup(L("Volets", "Flaps"), [
        ["0", "cfg.flaps", { pos: 0 }, () => (sys()?.flaps ?? -1) === 0],
        ["½", "cfg.flaps", { pos: 0.5 }, () => sys()?.flaps === 0.5],
        [L("Pleins", "Full"), "cfg.flaps", { pos: 1 }, () => sys()?.flaps === 1],
      ]),
      actGroup(L("Aérofrein", "Air brake"), [
        [L("Rentré", "In"), "cfg.brake", { on: false }, () => (sys()?.brake ?? 1) === 0],
        [L("Sorti", "Out"), "cfg.brake", { on: true }, () => (sys()?.brake ?? 0) > 0],
      ]),
      actGroup("SAS", [
        ["Off", "cfg.sas", { on: false }, () => snapNow()?.auto?.sas === false],
        ["On", "cfg.sas", { on: true }, () => !!snapNow()?.auto?.sas],
      ]),
    );
  } else if (v === "telemetry") {
    bar.append(
      selectControl(
        [["multi", L("Vue d’ensemble", "Overview")], ...METRICS.map((m) => [m.key, m.name()] as [string, string])],
        views.channel,
        L("Mesure affichée", "Measure shown"),
        (c) => {
          views.channel = c as typeof views.channel;
          views.request();
        },
      ),
      selectControl(
        [
          ["60", "1 min"],
          ["300", "5 min"],
          ["600", "10 min"],
          ["3600", "1 h"],
        ],
        String(views.window),
        L("Fenêtre de temps", "Time window"),
        (w) => {
          views.window = Number(w);
          views.request();
        },
      ),
    );
    const pause = button(
      views.paused ? L("Reprendre", "Resume") : L("Figer", "Freeze"),
      () => {
        views.togglePause();
        controls();
      },
      "pause-chart",
    );
    pause.setAttribute("aria-pressed", String(views.paused));
    const cursor = document.createElement("input");
    cursor.type = "range";
    cursor.min = "0";
    cursor.max = "100";
    cursor.value = String(views.inspect * 100);
    cursor.setAttribute("aria-label", L("Instant de la courbe", "The curve's instant"));
    cursor.addEventListener("input", () => {
      views.inspect = Number(cursor.value) / 100;
      views.request();
    });
    views.onInspect = () => {
      cursor.value = String(views.inspect * 100);
    };
    bar.append(pause, cursor, button("CSV", download));
  }
  // (out of a craft at rest: its pilot on foot, the console following him — back aboard from there: craft/foot.ts)
  if (v === "map" && (profile === "jet" || profile === "heli" || profile === "space"))
    bar.append(actButton(L("Sortir à pied", "Go out on foot"), "foot.out", {}, "foot-out"));
  noteOf(v);
}
function noteOf(v: CrewView) {
  $("view-note").textContent = L(...NOTES[v]);
  // (the coastlines' source: where they are drawn)
  $("map-credit").hidden = v !== "map" && v !== "globe";
}
function setView(view: CrewView) {
  views.setView(view);
  if (view === "school") void parts.want("school");
  if (view === "system") void parts.want("sysmap");
  partHere();
  // (CK1 — this post's view on this tablet, for its return)
  if (profile) store.set(`kerr.crew.view.${profile}.${station.id}`, view);
  deck.show(view === "command");
  $("view-title").textContent = viewName(view);
  $("instruments").setAttribute(
    "aria-label",
    L(
      `${viewName(view)} du pilote suivi ; contrôles disponibles au-dessus de la vue`,
      `The followed pilot's ${viewName(view)}; controls above the view`,
    ),
  );
  for (const b of $("views").querySelectorAll("button")) {
    b.classList.toggle("active", b.dataset.view === view);
    b.setAttribute("aria-pressed", String(b.dataset.view === view));
  }
  document.querySelector<HTMLElement>(".zoom")!.hidden = [
    "pfd",
    "orbit",
    "sdash",
    "navball",
    "dock",
    "budget",
    "eecom",
    "timeline",
    "rel",
    "ground",
    "descent",
    "hover",
    "guide",
    "launch",
    "entry",
    "arm",
    "osd",
    "walk",
    "school",
    "command",
  ].includes(view);
  if (view === "system") views.map3d.ahead = 0;
  // (the spacecraft's flight computer under every view of its console — K6: each station acts from its own)
  // (the aircraft's MCP or FCU under its flight views — CK2: the ND and the approach too, where the copilot sets the plan's guidance and arms
  // the approach)
  syncMcpKind();
  $("views").querySelector<HTMLElement>(`[data-view=${view}]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  controls();
  showCrew(false);
}
const ICONS: Record<CrewView, string> = {
  air: '<path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>',
  sdash:
    '<rect x="3" y="3" width="11" height="11" rx="2"/><rect x="16" y="3" width="5" height="18" rx="2"/><rect x="3" y="16" width="11" height="5" rx="2"/>',
  navball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><circle cx="12" cy="8" r="1.6"/><path d="M8 12l4 3 4-3"/>',
  dock: '<rect x="3" y="9" width="7" height="6" rx="1"/><path d="M10 12h4"/><circle cx="18" cy="12" r="3"/>',
  budget: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  eecom: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  timeline: '<path d="M3 12h18"/><circle cx="7" cy="12" r="2"/><circle cx="14" cy="12" r="2"/><path d="M19 9v6"/>',
  rel: '<circle cx="8" cy="12" r="5"/><circle cx="17" cy="12" r="4"/><path d="M8 12V9M17 12l2-2"/>',
  ground: '<circle cx="12" cy="12" r="9"/><path d="M5 15c4-6 10-6 14-3"/><circle cx="16" cy="11" r="1.5"/>',
  descent: '<path d="M12 3v11M8 10l4 4 4-4"/><path d="M4 20h16"/><path d="M8 17l-2 3M16 17l2 3"/>',
  system:
    '<circle cx="12" cy="12" r="2.5"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/><ellipse cx="12" cy="12" rx="5.5" ry="2.3"/><circle cx="21" cy="12" r="1.2"/>',
  orbit:
    '<ellipse cx="12" cy="12" rx="9" ry="5" transform="rotate(-25 12 12)"/><circle cx="12" cy="12" r="2.5"/><circle cx="19" cy="8" r="1.2"/>',
  dash: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
  pfd: '<circle cx="12" cy="12" r="9"/><path d="M3 13h18M8 12h-3M19 12h-3M10 12l2 2 2-2"/>',
  nd: '<path d="M4 18a9 9 0 0 1 16 0"/><path d="M12 18l-2.5-6L12 4l2.5 8z"/>',
  approach: '<path d="M4 20h16"/><path d="M12 20V9"/><path d="M5 6l7 3 7-3"/>',
  v3d: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/>',
  schematic: '<path d="M12 3v18M5 9l7-2 7 2M8 18l4-1 4 1"/><circle cx="12" cy="12" r="1.5"/>',
  plan: '<path d="M3 18l5-6 4 3 4-7 5 4"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="8" r="1.5"/>',
  telemetry: '<path d="M3 17l4-5 4 3 4-8 6 6"/><path d="M3 21h18"/>',
  obc: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 9.5l3 2.5-3 2.5M12 14.5h5"/>',
  hover:
    '<path d="M4 5h16M12 5v3"/><rect x="7.5" y="8" width="9" height="5" rx="2.5"/><path d="M12 13v5"/><circle cx="12" cy="20" r="1.6"/>',
  guide: '<path d="M4 20V4M4 20h16"/><path d="M5 18c5 0 5-11 14-12"/><circle cx="13" cy="10.5" r="1.8"/>',
  launch: '<path d="M12 2c3 3 3 9 1.5 13h-3C9 11 9 5 12 2z"/><path d="M9.5 12L7 16v3l3.5-3M14.5 12l2.5 4v3l-3.5-3"/><path d="M12 18v4"/>',
  entry: '<path d="M3 5c6 1 12 5 16 13"/><path d="M19 12v6h-6"/><path d="M3 21h18"/>',
  arm: '<path d="M4 20l4-8 7-4 5 3"/><circle cx="8" cy="12" r="1.6"/><circle cx="15" cy="8" r="1.6"/><path d="M20 11l1 3M20 11l-3 1"/>',
  osd: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 14l5-1.5M21 11l-5 1.5M10.5 12h3"/>',
  school: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V17c3.5 2.6 8.5 2.6 12 0v-5.5M22 9v6"/>',
  walk: '<circle cx="13" cy="4" r="2"/><path d="M12 8l-2 6 4 3v5M10 14l-3 7M12 8l4 3 3-1M12 8l-4 2v3"/>',
  command: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3v5.8M12 15.2V21M3 12h5.8M15.2 12H21"/>',
};
/** the header's badge: the profile and the craft followed (F-35 · TACTIQUE, VAISSEAU · ENDURANCE) */
function syncBadge() {
  const own = model.own();
  const c = snapNow()?.craft ?? (own && (own.snapshot || own.age <= 3) ? lastCraft : null);
  // (a spacecraft's console: the station, aboard or on the ground — and the light's time from there)
  const link = model.selected !== null ? model.linkOf(model.selected) : { delay: 0, cut: false };
  // (aboard on the pilot's agreement: waiting for it, or refused — then on the ground, its light's time)
  const asked = model.selected !== null ? aboardAsked.get(model.selected) : undefined;
  const accepted = model.selected === null || model.aboardWith(model.selected);
  const where = stationWhere(station.place, accepted, asked, link);
  $("profile-badge").textContent = profileBadge(
    profile,
    // (no craft: said — « F-35 » stood there, whatever had been left)
    c || snapNow() ? c?.name : L("sans appareil", "no craft"),
    station.call,
    where,
    // (a phase of the craft told, never the one left)
    profile === "jet" && lastPhase && c ? { name: PHASE_NAME[lastPhase](), auto: autoView } : undefined,
  );
  $("profile-badge").classList.toggle("cut", link.cut);
}
/** the console's profile now (PLAN-VAISSEAUX K2 — profile.ts): the craft followed's — its views, its tiles, its theme */
let profile: CrewProfile | null = null;
/** the part of the console the craft followed has of its own (craft-table.ts; null: none) */
let partId: PartId | null = null;
/** the part that draws the view shown beside the console's own: the exercises', else the craft's */
const partDrawn = (): PartId | null => (views.view === "school" ? "school" : partId);
/** what the view shown needs: the first of them that is not here yet, else the part that draws it */
function partNow(): PartId | null {
  const needs: (PartId | null)[] = [
    ...(profile === "space" ? (["space", ...(views.view === "system" ? (["sysmap"] as const) : [])] as const) : []),
    partDrawn(),
  ];
  return needs.find((n) => n && parts.state(n) !== "ready") ?? partDrawn();
}
/** the craft followed (its own views and tiles — AUDIT-CREW priority 4: the Lander's descent, the Endurance's ring) */
let craftKey = "";
const keyOf = (c: { id?: string; lands?: boolean; ring?: boolean } | null | undefined) => `${c?.id ?? ""}:${!!c?.lands}:${!!c?.ring}`;
const SHARED_VIEWS: ReadonlySet<CrewView> = new Set(["globe", "map", "nd", "school", "telemetry", "command", "obc"]);
/** the last craft its pilot's snapshots named: its console stays when they stop (profile.ts profileNow) */
let lastCraft: NonNullable<import("../net/instruments").InstrumentSnapshot["craft"]> | null = null;
function setProfile(p: CrewProfile) {
  const now = snapNow();
  if (now) lastCraft = now.craft ?? null;
  const craft = now ? now.craft : lastCraft && consoleFor(p, lastCraft.id).profile === p ? lastCraft : undefined;
  const key = keyOf(craft);
  if (p === profile && key === craftKey) return;
  // (another kind of craft: a view of every craft's — the map, the globe… — is kept, not one that says another thing on each)
  const moved = profile !== null && p !== profile;
  // (from a craft followed, not from the page just opened)
  const from = !craftKey.startsWith(":") && craftKey !== "" && craftKey !== "#";
  // (what was said of the craft left: gone with it)
  notice("");
  profile = p;
  craftKey = key;
  document.body.dataset.profile = p;
  partId = consoleFor(p, craft?.id).part ?? null;
  partHere();
  if (p === "space") void parts.want("space");
  if (partId) void parts.want(partId);
  deck.setCraft(p === "jet", craft?.id ?? "");
  views.approaches = p === "jet" || p === "space";
  syncBadge();
  $("views").replaceChildren();
  // (CK1 — an aircraft: the post's own views, in its order)
  const list = p === "jet" ? postViews(station.id, craftViews(p, craft)) : craftViews(p, craft);
  for (const view of list) {
    const b = button("", () => {
      // (the craft just changed: its own strip first — a view it has not is not opened)
      syncCraft();
      if ($("views").querySelector(`[data-view=${view}]`)) setView(view);
    });
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[view]}</svg><span>${viewName(view)}</span>`;
    b.dataset.view = view;
    $("views").append(b);
  }
  $("metrics").replaceChildren();
  // (CK1 — the post's last view on this tablet, kept across a reload or a lost link)
  const stored = store.get(`kerr.crew.view.${p}.${station.id}`) as CrewView | null;
  // (the view kept when the other profile has it — the globe, the telemetry —, else the station's, the profile's first)
  const keep =
    moved && from && SHARED_VIEWS.has(views.view) && list.includes(views.view)
      ? views.view
      : stored && list.includes(stored)
        ? stored
        : list.includes(views.view) && (!moved || SHARED_VIEWS.has(views.view))
          ? views.view
          : p === "space" && list.includes(station.view)
            ? station.view
            : viewIn(p, views.view);
  setView(list.includes(keep) ? keep : list[0]!);
  delete mcp.dataset.sig;
  autoButton();
}
views.onOpen = setView;
$("zoom-in").addEventListener("click", () => views.zoomBy(1.333));
$("zoom-out").addEventListener("click", () => views.zoomBy(0.75));
const unitsButton = $("units-button");
function setUnits(sys: "metric" | "imperial") {
  views.units = sys;
  store.set("kerr.crew.units", sys);
  unitsButton.textContent = sys === "metric" ? L("MÉTRIQUE", "METRIC") : L("IMPÉRIAL", "IMPERIAL");
  for (const e of $("metrics").children) (e as HTMLElement).dataset.unit = "";
  refresh();
  views.request();
}
unitsButton.addEventListener("click", () => setUnits(views.units === "metric" ? "imperial" : "metric"));
function download() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([model.csv()], { type: "text/csv" }));
  a.download = `kerr-crew-${model.selected ?? "flight"}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** the strip's tiles: the measures a glance needs, their state (amber, red) and trend — each profile its own
 *  (PLAN-VAISSEAUX K2: the spacecraft's Δv, propellant, apsides, period, next event, g, dτ/dt, the link) */
const TILES: Record<TileKey, { name: () => string; unit: (u: ReturnType<typeof unitsOf>) => string }> = {
  alt: { name: () => "Altitude", unit: (u) => u.altName.toLowerCase() },
  speed: { name: () => L("Vitesse", "Speed"), unit: (u) => u.spdName.toLowerCase() },
  vz: { name: () => L("Vario", "V/S"), unit: (u) => u.vsName.toLowerCase() },
  mach: { name: () => "Mach", unit: () => "" },
  g: { name: () => L("Charge", "Load"), unit: () => "g" },
  hdg: { name: () => L("Cap", "Heading"), unit: () => "°" },
  fuel: { name: () => L("Carburant", "Fuel"), unit: () => "%" },
  agl: { name: () => L("Hauteur sol", "Height AGL"), unit: (u) => u.altName.toLowerCase() },
  dv: { name: () => L("Δv restant", "Δv left"), unit: () => "m/s" },
  prop: { name: () => L("Ergols", "Propellant"), unit: () => "%" },
  pe: { name: () => L("Périapside", "Periapsis"), unit: () => "km" },
  ap: { name: () => L("Apoapside", "Apoapsis"), unit: () => "km" },
  period: { name: () => L("Période", "Period"), unit: () => "" },
  next: { name: () => L("Prochain", "Next"), unit: () => "" },
  dtau: { name: () => "dτ/dt", unit: () => "" },
  link: { name: () => L("Liaison", "Link"), unit: () => "" },
  hs: { name: () => L("Vitesse horiz.", "Horiz. speed"), unit: (u) => u.spdName.toLowerCase() },
  ring: { name: () => L("Anneau", "Ring"), unit: () => L("tr/min", "rpm") },
  gs: { name: () => L("Vitesse sol", "Ground speed"), unit: (u) => u.spdName.toLowerCase() },
  torque: { name: () => L("Couple", "Torque"), unit: () => "%" },
  nr: { name: () => "Rotor", unit: () => "%" },
  pack: { name: () => L("Batterie", "Battery"), unit: () => "%" },
  home: { name: () => L("Décollage", "Home"), unit: () => "" },
  armed: { name: () => "Mode", unit: () => "" },
  door: { name: () => L("Son appareil", "His craft"), unit: () => "" },
  clock: { name: () => L("Temps de vol", "Flight time"), unit: () => "" },
  tank: { name: () => L("Réservoir", "Tank"), unit: () => "%" },
};
function tiles(own: ReturnType<typeof model.own>) {
  const box = $("metrics");
  const u = unitsOf(views.units);
  const keys = craftTiles(profile ?? "jet", snapNow()?.craft, stripOf(snapNow()));
  // (another phase, another strip: climbing, in the air, in orbit)
  if (box.dataset.keys !== keys.join() || !box.childElementCount) {
    box.dataset.keys = keys.join();
    box.replaceChildren();
    for (const k of keys) {
      const e = el("div", "", "metric");
      e.dataset.key = k;
      e.append(el("small", TILES[k].name()), el("strong", "—"), el("em", ""));
      box.append(e);
    }
  }
  for (const k of keys) {
    const e = box.querySelector<HTMLElement>(`[data-key=${k}]`)!;
    const v = tileValue(k, own, u, TILES[k].unit(u));
    if (v.title !== undefined) e.title = v.title;
    const text = v.text,
      unit = v.unit,
      state = v.state;
    e.querySelector("strong")!.textContent = text;
    e.querySelector("em")!.textContent = unit;
    e.dataset.state = state;
  }
}
/** the alert touched: why it is on, what to do — the words of the pilot's own page (ui/hud/alerts.ts), asked of his game */
let asked: string | null = null;
function alertHelp() {
  const box = $("alert-help");
  const lit = !!asked && !!snapNow()?.alerts?.some((a) => a.id === asked);
  if (!lit) asked = null;
  box.hidden = !lit;
  for (const b of $("alerts").querySelectorAll<HTMLElement>("[data-alert]"))
    b.setAttribute("aria-expanded", String(b.dataset.alert === asked));
  if (!lit) return;
  const h = host.told<{ id: string; why: { fr: string; en: string }; todo: { fr: string; en: string } }[]>("alerts", 2000);
  const x = Array.isArray(h) ? h.find((a) => a.id === asked) : undefined;
  const key = JSON.stringify([lang(), asked, x]);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(
    ...(x
      ? [el("b", L("Pourquoi", "Why")), el("span", Lp(x.why)), el("b", L("À faire", "To do")), el("span", Lp(x.todo))]
      : [el("span", L("En attente du pilote…", "Waiting for the pilot…"))]),
  );
}
/** the annunciator: the warnings red and blinking, the cautions amber */
let alertKey = "";
function alerts(own: ReturnType<typeof model.own>) {
  const list = own && own.age < 3 ? alertsShown(own.snapshot) : [];
  const key = JSON.stringify([lang(), list]);
  alertHelp();
  if (key === alertKey) return;
  alertKey = key;
  $("alerts").replaceChildren(
    ...list.map((a) => {
      const cls = `alert${a.red ? " warning" : ""}`;
      // (one of the pilot's own: touched, why it is on and what to do)
      if (!a.id) return el("span", a.text, cls);
      const b = button(a.text, () => {
        asked = asked === a.id ? null : a.id;
        alertHelp();
      });
      b.className = cls;
      b.dataset.alert = a.id;
      return b;
    }),
    ...(list.length ? [actButton(L("Acquitter", "Silence"), "cfg.ack", {}, "ack-alarm")] : []),
  );
  syncActs();
}

/**
 * A control that gives an order: busy until the pilot answers, its result said (a refusal also by a short
 * vibration on a phone), unusable while its family is closed (the lock, the craft, the mode) — the reason its title.
 */
function actButton(text: string, act: Act, args: Args | (() => Args) = {}, id?: string, done?: (ok: boolean, r: Done) => void) {
  const b = button(text, () => void fire(b, act, typeof args === "function" ? args() : args, done), id);
  b.dataset.act = act;
  return b;
}
async function fire(b: HTMLElement | null, act: Act, args: Args, done?: (ok: boolean, r: Done) => void) {
  b?.setAttribute("aria-busy", "true");
  const r = await actions.send(act, args);
  b?.removeAttribute("aria-busy");
  b?.classList.remove("ok", "ko");
  void b?.offsetWidth;
  b?.classList.add(r.ok ? "ok" : "ko");
  const what = actions.label(act, args);
  const What = what.charAt(0).toUpperCase() + what.slice(1);
  notice(r.ok ? `${What} ✓` : `${What} — ${r.msg || L("refusé", "refused")}`);
  if (!r.ok) navigator.vibrate?.(60);
  done?.(r.ok, r);
  refresh();
  return r;
}
/** the controls that show a state of the pilot's (the gear down, the SAS…): their pressed look from his instruments */
const pressedOf = new Map<HTMLElement, () => boolean>();
/**
 * A group of ordering buttons, one of them lit as the pilot's state says (read at 4 Hz, not assumed): a title, and
 * each choice's words, act, arguments and whether it is the state now.
 */
function actGroup(title: string, items: [string, Act, Args, () => boolean][]) {
  const g = el("div", "", "seg act-seg");
  g.setAttribute("role", "group");
  g.setAttribute("aria-label", title);
  g.append(el("span", title, "seg-title"));
  for (const [text, act, args, on] of items) {
    const b = actButton(text, act, args);
    pressedOf.set(b, on);
    g.append(b);
  }
  return g;
}
/**
 * An order given only by holding (a shot): the finger kept down `ms` — a ring fills — or, from a keyboard, a second
 * press within 1.5 s. Let go early: nothing sent. Never a pilot's validation (all is allowed): a gesture against slips.
 */
function holdButton(text: string, act: Act, args: () => Args, id: string, ms = 600) {
  const b = el("button", text, "hold-btn") as HTMLButtonElement;
  b.type = "button";
  b.id = id;
  b.dataset.act = act;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed = 0;
  const go = () => void fire(b, act, args());
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    b.classList.remove("holding");
  };
  b.addEventListener("pointerdown", (e) => {
    if (b.disabled) return;
    e.preventDefault();
    b.style.setProperty("--hold", `${ms}ms`);
    b.classList.add("holding");
    timer = setTimeout(() => {
      stop();
      go();
    }, ms);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, stop);
  b.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (performance.now() - armed < 1500) {
      armed = 0;
      b.classList.remove("armed");
      go();
    } else {
      armed = performance.now();
      b.classList.add("armed");
      notice(L(`${text} : appuyer encore pour confirmer`, `${text}: press again to confirm`));
      setTimeout(() => b.classList.remove("armed"), 1500);
    }
  });
  b.title = L("Maintenir l’appui", "Press and hold");
  return b;
}

/** the pilot followed's snapshot now (fresh), for the controls' states */
const snapNow = () => {
  const own = model.own();
  return own && own.age < 3 ? own.snapshot : null;
};

/** every control that gives an order: on or off as its family is open */
function syncActs() {
  const armsBox = document.querySelector<HTMLElement>(".arms-state");
  if (armsBox) {
    const a = snapNow()?.arms;
    const s = a?.stores ?? {};
    armsBox.textContent = !a
      ? ""
      : `${a.live ? L("ARMES ACTIVES", "WEAPONS LIVE") : L("HORS COMBAT", "NO FIGHT")} · 120×${s.aim120 ?? 0} 9X×${s.aim9x ?? 0} JDAM×${s.jdam ?? 0} JSM×${s.jsm ?? 0}${a.lock ? ` · ${L("VERROU", "LOCK")} ${a.lock}` : ""}`;
    armsBox.dataset.live = String(!!a?.live);
  }
  for (const [b, on] of pressedOf) {
    if (!b.isConnected) {
      pressedOf.delete(b);
      continue;
    }
    b.setAttribute("aria-pressed", String(on()));
  }
  const out = document.getElementById("foot-out");
  if (out)
    out.dataset.held =
      snapNow()?.craft?.status === "landed" ? "" : L("L’appareil doit être posé, à l’arrêt", "The craft must be landed, at rest");
  for (const b of document.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>("[data-act]")) {
    const fam = ACTS[b.dataset.act as Act]?.fam;
    const can = fam ? actions.can(fam) : { ok: false, why: "" };
    // (a control held back for its own reason — a failure's action before its checklist is ticked: K6)
    const held = b.dataset.held ?? "";
    b.disabled = !can.ok || !!held;
    b.title = !can.ok ? can.why : held;
  }
}
// ---- the MCP (PLAN-CREW-ACTIONS A3): the aircraft's autopilot set as a copilot sets it — under the PFD and the dashboard
const mcp = $("mcp");
/** a selector's value turned but not yet sent (sent once the finger rests 400 ms), its time */
const pend: { alt?: number; hdg?: number; spd?: number; at: number } = { at: 0 };
let pendTimer: ReturnType<typeof setTimeout> | undefined;
/** the selectors' targets now: the pending turn, else the pilot's selected, else the flight's own figure */
function mcpNow() {
  const s = snapNow();
  const a = s?.auto,
    f = s?.flight;
  const recent = performance.now() - pend.at < 2500;
  return {
    alt: (recent ? pend.alt : undefined) ?? a?.alt ?? s?.metrics.alt ?? 0,
    // (0 … 360: the pilot's may come as −145, shown so by the selector and sent so to a holding pattern)
    hdg: (recent ? pend.hdg : undefined) ?? (((((a?.hdg ?? f?.hdg ?? 0) * 180) / Math.PI) % 360) + 360) % 360,
    spd: (recent ? pend.spd : undefined) ?? a?.spd ?? f?.tas ?? s?.metrics.speed ?? 0,
  };
}
function sendPend() {
  const args: Args = {};
  if (pend.alt !== undefined) args.alt = Math.round(Math.max(0, Math.min(20_000, pend.alt)));
  if (pend.hdg !== undefined) args.hdgDeg = ((Math.round(pend.hdg) % 360) + 360) % 360;
  if (pend.spd !== undefined) args.spd = Math.round(Math.max(30, Math.min(700, pend.spd)));
  pend.alt = pend.hdg = pend.spd = undefined;
  if (Object.keys(args).length) void fire(mcp.querySelector("[data-act='ap.set']"), "ap.set", args);
}
/** a selector: − and + (held: repeating, faster), its value; turned values sent together once the finger rests */
function selector(key: "alt" | "hdg" | "spd", title: string) {
  const box = el("div", "", "knob");
  box.dataset.key = key;
  const u = () => unitsOf(views.units);
  const step = () => (key === "hdg" ? 1 : key === "alt" ? 100 / u().alt(1) : 5 / u().spd(1));
  const value = el("output", "—", "knob-value");
  const turn = (dir: number, fast: boolean) => {
    const now = mcpNow();
    let v = (pend[key] ?? now[key]) + dir * step() * (fast ? 10 : 1);
    if (key === "hdg") v = ((v % 360) + 360) % 360;
    pend[key] = v;
    pend.at = performance.now();
    clearTimeout(pendTimer);
    pendTimer = setTimeout(sendPend, 400);
    syncMcp();
  };
  const hold = (dir: number, text: string, label: string) => {
    const b = el("button", text, "knob-step") as HTMLButtonElement;
    b.type = "button";
    b.dataset.act = "ap.set";
    b.setAttribute("aria-label", label);
    stepWhileHeld(b, (n) => turn(dir, n > 8));
    b.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        turn(dir, e.shiftKey);
      }
    });
    return b;
  };
  box.append(
    el("span", title, "knob-title"),
    hold(-1, "−", `${title} ${L("moins", "down")}`),
    value,
    hold(1, "+", `${title} ${L("plus", "up")}`),
  );
  return box;
}
/** the MCP's kind follows the pilot's craft: an aircraft's autopilot, or a spacecraft's flight computer */
/** what the craft's own parts are given (craft/host.ts): this console's one way of ordering, its pilot's figures */
const told = new ToldDesk((to, what) => void net.event({ kind: "crew-tools-ask", to, what }));
const host: PanelHost = {
  snap: () => snapNow() ?? null,
  units: () => unitsOf(views.units),
  station: () => station.id,
  act: (text, act, args = {}, id, done) => actButton(text, act, args, id, (ok) => done?.(ok)),
  hold: (text, act, args, id) => holdButton(text, act, args, id),
  group: (title, items) => actGroup(title, items),
  pop: (title, body) => fcPop(title, body),
  lit: (b, on) => void pressedOf.set(b, on),
  send: (act, args, from = null) => void fire(from, act, args),
  told: <T>(what: string, every = 4000) => {
    const to = model.selected;
    if (to === null || !net.room) return null;
    return told.get(to, snapNow()?.craft?.id ?? "", what, every) as T | null;
  },
};
net.on("event", ({ from, ev }) => {
  const e = ev as { kind: string; to?: unknown; what?: unknown; data?: unknown };
  if (e.kind !== "crew-told" || e.to !== net.room?.slot || from !== model.selected || typeof e.what !== "string") return;
  told.heard(from, e.what, e.data);
});
/** the craft's own parts (craft/index.ts), fetched when one is followed; what stands in their way said over the view */
const parts = new CraftParts(partHere, () => siteChanged(location.href.split("#")[0]!, ownScript()));
const ownScript = () => document.querySelector<HTMLScriptElement>("script[type=module][src]")?.getAttribute("src") ?? undefined;
function partHere() {
  views.part = parts.get(partDrawn());
  views.space = parts.get("space")?.space ?? null;
  views.sysmap = parts.get("sysmap")?.sysmap ?? null;
  const s = parts.state(partNow());
  const box = $("part-state");
  box.hidden = s !== "offline" && s !== "outdated";
  views.partSays = box.hidden ? "" : " ";
  if (!box.hidden)
    box.replaceChildren(
      el(
        "p",
        s === "outdated"
          ? L("La console a été mise à jour. Rechargez-la pour cet appareil.", "The console was updated. Reload it for this craft.")
          : L("Pas de réseau : les vues de cet appareil manquent encore.", "No network: this craft's views are still missing."),
      ),
      s === "outdated"
        ? button(L("Recharger", "Reload"), again, "part-reload")
        : button(L("Réessayer", "Try again"), () => void parts.want(partNow()!), "part-retry"),
    );
  delete mcp.dataset.sig;
  syncMcpKind();
  views.request();
}
/** the page loaded anew, back in its room by itself (its code in the address; a password asked again) */
function again() {
  try {
    sessionStorage.setItem("kerr.crew.again", net.room?.code ?? "");
  } catch {}
  location.reload();
}
addEventListener("online", () => {
  const p = partNow();
  if (p && parts.state(p) === "offline") void parts.want(p);
});
function syncMcpKind() {
  // (the craft's own, by the view — panel.ts)
  const kind = panelOf(profile, views.view, snapNow());
  const own = kind === "craft" ? (views.part?.panel?.(host, views.view) ?? null) : null;
  mcp.hidden = !kind || (kind === "craft" && !own);
  if (!kind || mcp.hidden) return;
  if (own) {
    // (a craft's own panel — craft/ —: built for its view, its station; then kept with its pilot's figures)
    const sig = `${own.sig}:${station.id}:${lang()}`;
    if (mcp.dataset.sig !== sig) {
      mcp.dataset.kind = "craft";
      mcp.dataset.sig = sig;
      mcp.replaceChildren(...own.build());
      syncActs();
    }
    own.sync?.();
    return;
  }
  // (the spacecraft's panel rebuilt for another station or craft — its pops' order, the Endurance's ring)
  const sig =
    kind === "space"
      ? `space:${station.id}:${snapNow()?.craft?.id ?? ""}:${!!snapNow()?.craft?.ring}:${!!snapNow()?.desc}:${!!views.part}`
      : kind;
  if ((mcp.dataset.sig ?? mcp.dataset.kind) === sig && mcp.childElementCount) return;
  // (its kind said plainly — "arms", "space", "jet" —, its signature beside it)
  if (kind === "jsys") buildJsys();
  else if (kind === "arms") buildArms();
  else if (kind === "space") buildFc();
  else buildMcp();
  mcp.dataset.sig = sig;
}
/** the F-35's weapons (PLAN-CREW-ACTIONS A5), the backseater's: the radar, the weapon, the lock, the shots, the decoys */
function buildArms() {
  mcp.replaceChildren();
  mcp.dataset.kind = "arms";
  const arms = () => snapNow()?.arms;
  const sw = el("div", "", "mcp-sw arms-sw");
  sw.append(
    actGroup("Radar", [
      ["RWS", "wp.radar", { mode: "RWS" }, () => arms()?.mode === "RWS"],
      ["TWS", "wp.radar", { mode: "TWS" }, () => arms()?.mode === "TWS"],
      ["STT", "wp.radar", { mode: "STT" }, () => arms()?.mode === "STT"],
    ]),
    actGroup(L("Arme", "Weapon"), [
      ["AIM-120", "wp.select", { weapon: "aim120" }, () => arms()?.sel === "aim120"],
      ["AIM-9X", "wp.select", { weapon: "aim9x" }, () => arms()?.sel === "aim9x"],
      ["GBU-32", "wp.select", { weapon: "jdam" }, () => arms()?.sel === "jdam"],
      ["JSM", "wp.select", { weapon: "jsm" }, () => arms()?.sel === "jsm"],
    ]),
  );
  const shots = el("div", "", "mcp-sw arms-shots");
  shots.append(
    actButton(L("Verrouiller", "Lock"), "wp.lock", {}, "wp-lock"),
    holdButton(L("TIR", "FIRE"), "wp.fire", () => ({}), "wp-fire"),
    holdButton(L("Canon", "Gun"), "wp.gun", () => ({ seconds: 1 }), "wp-gun"),
    actButton(L("Leurres", "Decoys"), "wp.cm", {}, "wp-cm"),
    el("span", "", "arms-state"),
  );
  mcp.append(sw, shots);
  syncActs();
}
function buildMcp() {
  mcp.replaceChildren();
  mcp.dataset.kind = "jet";
  /** a switch: its state the pilot's (4 Hz), but what it was just set to while his instruments catch up (1.5 s) */
  const toggle = (text: string, act: Act, args: (want: boolean) => Args, on: () => boolean, id: string) => {
    let local: { v: boolean; at: number } | null = null;
    let want = false;
    const state = () => (local && performance.now() - local.at < 1500 ? local.v : on());
    const b = actButton(
      text,
      act,
      () => {
        want = !state();
        return args(want);
      },
      id,
      (ok) => {
        if (ok) local = { v: want, at: performance.now() };
      },
    );
    pressedOf.set(b, state);
    return b;
  };
  const a = () => snapNow()?.auto;
  const app = document.createElement("details");
  app.className = "pan-controls mcp-pop";
  app.append(el("summary", "APP"));
  const appBox = el("div");
  const field = document.createElement("input");
  field.id = "mcp-app-field";
  field.placeholder = L("OACI (vide : le plus proche)", "ICAO (empty: the nearest)");
  field.setAttribute("aria-label", L("Terrain de l'approche ILS", "The ILS approach's airfield"));
  // (PLAN-APPROCHES AP6: the field's approaches — real (the FAA's, nav.dat's) and built, from the same tiles as the pilot's —, the
  // chosen one's transitions; choose, back to automatic, arm, cancel, go around; what is chosen and flown, and why)
  const apprSel = document.createElement("select");
  apprSel.id = "mcp-app-approach";
  apprSel.setAttribute("aria-label", L("L'approche", "The approach"));
  const viaSel = document.createElement("select");
  viaSel.id = "mcp-app-via";
  viaSel.setAttribute("aria-label", L("Sa transition", "Its transition"));
  const apprState = el("div", "", "mcp-app-state");
  apprState.id = "mcp-app-state";
  let apprList: Approach[] = [];
  const opt = (v: string, t: string) => Object.assign(document.createElement("option"), { value: v, textContent: t });
  const fillVias = () => {
    const a = apprList.find((x) => x.id === apprSel.value);
    const vias = a && a.source === "cifp" ? a.transitions.map((t) => t[0]?.fix ?? "").filter(Boolean) : [];
    viaSel.replaceChildren(
      opt("auto", L("Transition : auto", "Transition: auto")),
      opt("none", L("Guidage", "Vectors")),
      ...vias.map((v) => opt(v, v)),
    );
    viaSel.hidden = !vias.length;
  };
  const fillApproaches = async () => {
    const code = field.value.trim().toUpperCase();
    apprList = [];
    apprSel.replaceChildren(opt("auto", L("Approche : auto", "Approach: auto")));
    if (code.length >= 3) {
      const f = await fieldByCode(code);
      if (f) apprList = await approachesForAsync(f);
    }
    for (const a of apprList) apprSel.append(opt(a.id, approachText(a)));
    fillVias();
  };
  field.addEventListener("change", () => void fillApproaches());
  apprSel.addEventListener("change", fillVias);
  const dest = button(
    L("Destination", "Destination"),
    () => {
      const r = snapNow()?.route ?? [];
      const last = r.at(-1);
      if (last) field.value = last.name;
      void fillApproaches();
    },
    "mcp-app-dest",
  );
  const selArgs = (): Args => ({
    field: (field.value.trim() || "auto").slice(0, 12),
    ...(apprSel.value !== "auto" ? { approach: apprSel.value } : {}),
    ...(viaSel.value !== "auto" && !viaSel.hidden ? { via: viaSel.value } : {}),
  });
  appBox.append(
    field,
    dest,
    apprSel,
    viaSel,
    actButton(L("Choisir", "Choose"), "app.select", selArgs, "mcp-app-select"),
    actButton("Auto", "app.auto", {}, "mcp-app-auto"),
    actButton(L("Armer", "Arm"), "app.arm", {}, "mcp-app-arm"),
    actButton(L("Remise de gaz", "Go around"), "app.goAround", {}, "mcp-app-ga"),
    actButton("ILS", "ap.ils", () => (field.value.trim() ? { field: field.value.trim().slice(0, 12) } : {}), "mcp-ils"),
    actButton(L("Annuler l'ILS", "Cancel the ILS"), "ap.ilsOff", {}, "mcp-ils-off"),
    apprState,
  );
  fillVias();
  // (the approach's calls — PLAN-APPROCHES AP6: the ILS's phases on the pilot's instruments said to the crew as they change —
  // the localizer, the glideslope, the minimums, the flare, the touchdown, a go-around; the last kept in the box)
  let callPhase = "";
  let callMins = false;
  let lastCall = "";
  const CALLS: [RegExp, [string, string]][] = [
    [/^intercept$/, ["Interception de l'alignement", "Intercepting the localizer"]],
    [/^LOC(?!\*)/, ["Alignement capturé", "Localizer captured"]],
    [/^final$|\/G\/S$/, ["Glide capturé", "Glideslope captured"]],
    [/^hold$/, ["En attente", "Holding"]],
    [/^flare$|^FLARE/, ["Arrondi", "Flare"]],
    [/^rollout$|^ROLL OUT/, ["Toucher", "Touchdown"]],
    [/^missed$/, ["Remise de gaz", "Go around"]],
  ];
  setInterval(() => {
    const snap = snapNow();
    const I = snap?.ils;
    const ph = I?.phase ?? "";
    if (!I) {
      callPhase = "";
      callMins = false;
      return;
    }
    if (ph !== callPhase) {
      const hit = CALLS.find(([re]) => re.test(ph) && !re.test(callPhase));
      callPhase = ph;
      if (hit) {
        lastCall = L(...hit[1]);
        notice(`${L("Approche", "Approach")} · ${lastCall}`);
      }
    }
    const agl = snap?.flight?.agl;
    if (!callMins && /^final$|G\/S|LAND/.test(ph) && typeof agl === "number" && agl < 61) {
      callMins = true;
      lastCall = L("Minimums", "Minimums");
      notice(`${L("Approche", "Approach")} · ${lastCall}`);
    }
  }, 250);
  // (what is chosen — its generation — and what was flown, and why: read from the pilot's instruments)
  setInterval(() => {
    const A = snapNow()?.appr;
    if (!A) return void (apprState.textContent = "");
    const s = A.sel;
    const chosen =
      s.field === "auto"
        ? L("auto", "auto")
        : `${s.field} ${s.approach !== "auto" ? s.approach : s.rwy !== "auto" ? s.rwy : L("(auto)", "(auto)")}${s.via !== "auto" ? ` · ${s.via === "none" ? L("guidage", "vectors") : s.via}` : ""}`;
    const flown = A.flown ? ` — ${L("volée", "flown")} : ${A.flown.why}` : "";
    apprState.textContent = `${L("Choisie", "Chosen")} : ${chosen}${flown}${lastCall ? ` · ${lastCall}` : ""}`;
  }, 1000);
  app.append(appBox);
  const modes = document.createElement("details");
  modes.className = "pan-controls mcp-pop";
  modes.append(el("summary", L("Modes", "Modes")));
  const modeBox = el("div");
  // (the terrain following's height: shown in the console's units, kept in metres — syncMcp follows a units switch)
  const agl = document.createElement("input");
  agl.type = "number";
  agl.className = "mcp-agl";
  agl.dataset.si = "150";
  agl.addEventListener("input", () => {
    const v = agl.valueAsNumber / unitsOf(views.units).alt(1);
    if (Number.isFinite(v)) agl.dataset.si = String(Math.max(0, Math.min(1000, v)));
  });
  const here = () => {
    const g = model.own()?.geo;
    return g ? { lat: Math.round(g.lat * 1e5) / 1e5, lon: Math.round(g.lon * 1e5) / 1e5 } : {};
  };
  modeBox.append(
    actButton(L("Orbite ici", "Orbit here"), "ap.mode", () => ({ mode: "orbit", ...here() }), "mcp-orbit"),
    actButton(
      L("Circuit d'attente", "Holding pattern"),
      "ap.mode",
      () => ({ mode: "hold", inboundDeg: Math.round(mcpNow().hdg) % 360 }),
      "mcp-hold",
    ),
    agl,
    actButton(
      L("Suivi de terrain", "Terrain following"),
      "ap.mode",
      () => ({ mode: "tf", aglM: Math.round(Number(agl.dataset.si) || 150) }),
      "mcp-tf",
    ),
    actButton(L("Arrêter l'interception", "Stop the intercept"), "ap.traffic", { action: "stop" }, "mcp-stop"),
    actButton(L("Couper le mode", "Mode off"), "ap.mode", { mode: "off" }, "mcp-mode-off"),
  );
  modes.append(modeBox);
  // the refuelling (jet_mode's tanker): TEXACO set and joined behind a hose, the way it is flown, let go
  const aar = () => snapNow()?.aar ?? null;
  const fuel = document.createElement("details");
  fuel.className = "pan-controls mcp-pop";
  fuel.append(el("summary", "AAR"));
  const fuelBox = el("div");
  const near = document.createElement("label");
  near.className = "mcp-check";
  const nearBox = document.createElement("input");
  nearBox.type = "checkbox";
  nearBox.id = "mcp-tanker-near";
  near.append(nearBox, L("à 1,5 km, à notre altitude", "1.5 km ahead, at our height"));
  const aarModes = actGroup(L("Conduite", "Flown"), [
    [L("Auto", "Auto"), "ap.mode", { mode: "refuelMode", refuelMode: "auto" }, () => aar()?.mode === "auto"],
    [L("Assisté", "Assisted"), "ap.mode", { mode: "refuelMode", refuelMode: "assisted" }, () => aar()?.mode === "assisted"],
    [L("Manuel", "Manual"), "ap.mode", { mode: "refuelMode", refuelMode: "manual" }, () => aar()?.mode === "manual"],
  ]);
  aarModes.id = "mcp-aar-mode";
  fuelBox.append(
    actButton(
      L("Ravitailleur · tuyau droit", "Tanker · right hose"),
      "ap.mode",
      () => ({ mode: "tanker", side: "right", ...(nearBox.checked ? { near: true } : {}) }),
      "mcp-tanker",
    ),
    actButton(
      L("Tuyau gauche", "Left hose"),
      "ap.mode",
      () => ({ mode: "tanker", side: "left", ...(nearBox.checked ? { near: true } : {}) }),
      "mcp-tanker-left",
    ),
    near,
    aarModes,
    actButton(L("Arrêter le ravitaillement", "Stop the refuelling"), "ap.mode", { mode: "tankerOff" }, "mcp-tanker-off"),
  );
  fuel.append(fuelBox);
  const go = actButton(L("Remise de gaz", "Go-around"), "ap.goAround", {}, "mcp-ga");
  go.classList.add("mcp-ga");
  // (everything let go, as the pilot's ⌫ and TARS's release — Sam, 9 Dec 2026: the crew had none on an aircraft, only a spacecraft's)
  const rel = actButton(L("Tout relâcher", "Release all"), "ap.release", {}, "mcp-release");
  // (the A320: its own FCU and FMA — CK2 —, the approach and the go-around beside)
  if (snapNow()?.fcu) {
    mcp.dataset.kind = "a320";
    buildFcu(app, go, rel);
    return;
  }
  // the switches on one row (a phone scrolls it), the three selectors on the other
  const sw = el("div", "", "mcp-sw");
  sw.append(
    toggle(
      "AP",
      "ap.engage",
      (w) => ({ ap: w }),
      // (the game's lamp; an older pilot's none: read off the selectors held)
      () => a()?.ap ?? (a()?.alt != null || a()?.hdg != null),
      "mcp-ap",
    ),
    toggle(
      "A/THR",
      "ap.engage",
      (w) => ({ athr: w }),
      () => a()?.athr ?? a()?.spd != null,
      "mcp-athr",
    ),
    toggle(
      "LNAV",
      "ap.nav",
      (w) => ({ lnav: w }),
      () => !!a()?.lnav,
      "mcp-lnav",
    ),
    toggle(
      "VNAV",
      "ap.nav",
      (w) => ({ vnav: w }),
      () => !!a()?.vnav,
      "mcp-vnav",
    ),
    app,
    modes,
    fuel,
    go,
    rel,
  );
  const kn = el("div", "", "mcp-knobs");
  kn.append(selector("spd", L("VIT", "SPD")), selector("hdg", L("CAP", "HDG")), selector("alt", "ALT"));
  mcp.append(sw, kn, leverBox(false));
  syncMcp();
}
// ---- the A320's FCU (PLAN-CREW-COCKPIT CK2 — Sam: « FCU/MCP complets, chaque mode, chaque bouton, chaque présélection »): its FMA
// on top (the thrust, the vertical and lateral modes engaged — green — and armed — cyan —, the AP, FDs and A/THR), its four knobs
// (turned: preselected, the notches sent once the finger rests; PUSH: managed — the window dashed, a dot —; PULL: selected), its
// buttons lit as the pilot's FCU (AP1, AP2, A/THR, LOC, APPR, EXPED), its switches (SPD/MACH, HDG-V/S/TRK-FPA, the altitude's step,
// FD1, FD2). The same FMGC calls as the cockpit's (controller/fcu-acts.ts).
const fcuPend: Partial<Record<"spd" | "hdg" | "alt" | "vs", number>> & { at: number } = { at: 0 };
let fcuTimer: ReturnType<typeof setTimeout> | undefined;
// ---- the thrust lever (PLAN-CREW-COCKPIT CK5 — Sam: « tout sauf le manche »): the F-35's — a slider, ±5 %, its afterburner —, the A320's
// — its detents IDLE, CL, FLX/MCT, TOGA —; the lever's position the pilot's (4 Hz); one post at a time, the pilot's hand first (the pilot's
// game says so: net/lever-guard.ts)
function leverBox(a320: boolean) {
  const box = el("div", "", "lever");
  box.id = "lever";
  const now = () => snapNow()?.metrics.throttle ?? 0;
  const out = el("output", "—", "lever-value");
  out.id = "lever-value";
  const send = (pos: number) =>
    void fire(box.querySelector("[data-act]"), "fly.lever", { pos: Math.round(Math.min(1, Math.max(0, pos)) * 100) / 100 });
  box.append(el("span", L("MANETTE", "THROTTLE"), "knob-title"), out);
  if (a320) {
    const D: [string, number][] = [
      ["IDLE", 0],
      ["CL", 0.625],
      ["FLX/MCT", 0.805],
      ["TOGA", 1],
    ];
    for (const [n, v] of D) {
      const b = actButton(n, "fly.lever", { pos: v }, `lever-${n.toLowerCase().replace("/", "-")}`);
      pressedOf.set(b, () => Math.abs(now() - v) < 0.03);
      box.append(b);
    }
  } else {
    const range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = "100";
    range.id = "lever-range";
    range.dataset.act = "fly.lever";
    range.setAttribute("aria-label", L("Manette des gaz", "Throttle"));
    range.addEventListener("change", () => send(range.valueAsNumber / 100));
    box.append(
      actButton("−5", "fly.lever", () => ({ pos: Math.max(0, Math.round((now() - 0.05) * 100) / 100) }), "lever-dec"),
      range,
      actButton("+5", "fly.lever", () => ({ pos: Math.min(1, Math.round((now() + 0.05) * 100) / 100) }), "lever-inc"),
    );
    const ab = actButton(L("PC", "AB"), "fly.lever", () => ({ ab: !snapNow()?.auto?.ab }), "lever-ab");
    pressedOf.set(ab, () => !!snapNow()?.auto?.ab);
    // (the flight mode: the F-35's STOVL conversion, lit while converted)
    const st = actButton("STOVL", "cfg.stovl", {}, "lever-stovl");
    pressedOf.set(st, () => !!snapNow()?.sys?.stovl);
    box.append(ab, st);
  }
  return box;
}
/** the lever's figure and the slider from the pilot's (the slider left alone while the finger is on it) */
function syncLever() {
  const out = document.getElementById("lever-value");
  if (!out) return;
  const v = snapNow()?.metrics.throttle;
  out.textContent = v === undefined ? "—" : `${Math.round(v * 100)} %${snapNow()?.auto?.ab ? " · PC" : ""}`;
  const r = document.getElementById("lever-range") as HTMLInputElement | null;
  if (r && v !== undefined && document.activeElement !== r) r.value = String(Math.round(v * 100));
}
function buildFcu(app: HTMLElement, go: HTMLElement, rel: HTMLElement) {
  const F = () => snapNow()?.fcu;
  const fma = el("div", "", "fma");
  fma.id = "fcu-fma";
  for (const k of ["thr", "vert", "lat", "app", "eng"]) {
    const c = el("div", "", `fma-col fma-${k}`);
    c.append(el("b", "", "fma-on"), el("span", "", "fma-arm"));
    fma.append(c);
  }
  const lamp = (text: string, button: string, on: () => boolean) => {
    const b = actButton(text, "ap.fcu", { button }, `fcu-${button}`);
    pressedOf.set(b, on);
    return b;
  };
  const sw = el("div", "", "mcp-sw fcu-sw");
  sw.append(
    lamp("AP1", "ap1", () => !!F()?.ap1),
    lamp("AP2", "ap2", () => !!F()?.ap2),
    lamp("A/THR", "athr", () => !!F()?.athr),
    lamp("LOC", "loc", () => !!F()?.loc && !F()?.appr),
    lamp("APPR", "appr", () => !!F()?.appr),
    lamp("EXPED", "exped", () => !!F()?.exped),
    app,
    go,
    rel,
  );
  const sw2 = el("div", "", "mcp-sw fcu-sw");
  sw2.append(
    lamp("SPD/MACH", "spdMach", () => !!F()?.machMode),
    lamp("TRK-FPA", "trkFpa", () => !!F()?.trkFpa),
    lamp("ALT 1000", "altStep", () => F()?.altStep === 1000),
    lamp("FD1", "fd1", () => !!F()?.fd1),
    lamp("FD2", "fd2", () => !!F()?.fd2),
  );
  const kn = el("div", "", "mcp-knobs fcu-knobs");
  for (const key of ["spd", "hdg", "alt", "vs"] as const) {
    const box = el("div", "", "knob fcu-knob");
    box.dataset.fcu = key;
    const title = el("span", "", "knob-title");
    const value = el("output", "—", "knob-value");
    const send = () => {
      for (const k of ["spd", "hdg", "alt", "vs"] as const) {
        const n = fcuPend[k];
        if (n) void fire(box.querySelector("[data-act]"), "ap.fcu", { knob: k, op: "turn", n });
        delete fcuPend[k];
      }
    };
    const step = (dir: number) => {
      fcuPend[key] = (fcuPend[key] ?? 0) + dir;
      fcuPend.at = performance.now();
      clearTimeout(fcuTimer);
      fcuTimer = setTimeout(send, 350);
      syncFcu();
    };
    const turn = (dir: number, text: string) => {
      const b = el("button", text, "knob-step") as HTMLButtonElement;
      b.type = "button";
      b.dataset.act = "ap.fcu";
      b.id = `fcu-${key}-${dir > 0 ? "inc" : "dec"}`;
      b.setAttribute("aria-label", `${key.toUpperCase()} ${dir > 0 ? "+" : "−"}`);
      stepWhileHeld(b, (n) => step(dir * (n > 8 ? 10 : 1)));
      b.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          step(dir * (e.shiftKey ? 10 : 1));
        }
      });
      return b;
    };
    const pp = el("div", "", "fcu-pp");
    pp.append(
      actButton("PUSH", "ap.fcu", { knob: key, op: "push" }, `fcu-${key}-push`),
      actButton("PULL", "ap.fcu", { knob: key, op: "pull" }, `fcu-${key}-pull`),
    );
    box.append(title, turn(-1, "−"), value, turn(1, "+"), pp);
    kn.append(box);
  }
  mcp.append(fma, sw, sw2, kn, leverBox(true));
  syncFcu();
}
/** the FCU's windows and the FMA from the pilot's (the turns not yet sent shown on top, white) */
function syncFcu() {
  const S = snapNow()?.fcu;
  const fma = document.getElementById("fcu-fma");
  if (!S || !fma) return;
  const col = (k: string, on: string, arm: string, tone = "") => {
    const c = fma.querySelector<HTMLElement>(`.fma-${k}`)!;
    c.querySelector(".fma-on")!.textContent = on;
    c.querySelector(".fma-arm")!.textContent = arm;
    c.dataset.tone = tone;
  };
  col("thr", S.thrust || "", S.athr && !S.athrActive ? "A/THR" : "", S.athrActive ? "on" : "");
  col("vert", S.vert || "", S.vertArmed || "");
  col("lat", S.lat || "", S.latArmed || "");
  col("app", S.appr ? "CAT 3" : "", S.appr ? "APPR" : S.loc ? "LOC" : "");
  col(
    "eng",
    [S.ap1 && "AP1", S.ap2 && "AP2"].filter(Boolean).join("+"),
    `${S.fd1 ? 1 : "-"} FD ${S.fd2 ? 2 : "-"}${S.athr ? " · A/THR" : ""}`,
  );
  const recent = performance.now() - fcuPend.at < 2500;
  for (const box of document.querySelectorAll<HTMLElement>(".fcu-knob")) {
    const key = box.dataset.fcu as "spd" | "hdg" | "alt" | "vs";
    const n = recent ? (fcuPend[key] ?? 0) : 0;
    const managed =
      key === "spd"
        ? S.spdManaged
        : key === "hdg"
          ? S.hdgManaged
          : key === "alt"
            ? /CLB|DES|ALT CST/.test(S.vert) && !/OP |EXP /.test(S.vert)
            : false;
    const title =
      key === "spd"
        ? S.machMode
          ? "MACH"
          : "SPD"
        : key === "hdg"
          ? S.trkFpa
            ? "TRK"
            : "HDG"
          : key === "alt"
            ? "ALT"
            : S.trkFpa
              ? "FPA"
              : "V/S";
    box.querySelector(".knob-title")!.textContent = `${title}${managed ? " ●" : ""}`;
    const v =
      key === "spd"
        ? S.machMode
          ? Math.min(0.99, Math.max(0.1, S.mach + n * 0.01)).toFixed(2)
          : String(Math.min(399, Math.max(100, S.spd + n)))
        : key === "hdg"
          ? String((((S.hdg + n) % 360) + 360) % 360 || 360).padStart(3, "0")
          : key === "alt"
            ? String(Math.min(49_000, Math.max(100, S.alt + n * S.altStep)))
            : S.trkFpa
              ? (S.fpa + n * 0.1).toFixed(1)
              : `${S.vs + n * 100 >= 0 ? "+" : ""}${S.vs + n * 100}`;
    const out = box.querySelector("output")!;
    // (managed and not being turned: dashes, as the FCU's window)
    out.textContent = managed && !n && key !== "alt" ? "---" : key === "vs" && !/V\/S|FPA/.test(S.vert) && !n ? "-----" : v;
    out.dataset.state = n ? "turning" : managed ? "managed" : "selected";
  }
}
// ---- an aircraft's systems (PLAN-CREW-COCKPIT CK3 — Sam: « pages systèmes vivantes, pannes et checklists, actions des checklists »):
// under the synoptic, the A320's ECAM — its master lights, its E/WD's warnings and procedures (each line the cockpit's switches can do:
// its button; the thrust levers: the pilot's), its memos, its control panel, the STATUS page, the failures active — and the damage by
// zones with the extinguisher (F-35, A320). Rebuilt when the pilot's systems change (4 Hz at most).
let jsysKey = "";
function buildJsys() {
  mcp.replaceChildren();
  mcp.dataset.kind = "jsys";
  const box = el("div", "", "jsys");
  box.id = "jsys";
  mcp.append(box);
  jsysKey = "";
  syncJsys();
}
const ECOL: Record<string, string> = { r: "red", a: "amber", g: "green", c: "cyan", w: "white", m: "magenta" };
function ecamLine(r: { t: string; c: string }, extra?: HTMLElement) {
  const d = el("div", "", "ecam-line");
  d.append(el("span", r.t, `ecam-t ecam-${ECOL[r.c] ?? "white"}`));
  if (extra) d.append(extra);
  return d;
}
function syncJsys() {
  const box = document.getElementById("jsys");
  if (!box) return;
  const J = snapNow()?.jsys ?? null;
  const key = JSON.stringify(J);
  if (key === jsysKey) return;
  jsysKey = key;
  const parts: HTMLElement[] = [];
  const E = J?.ecam;
  if (E) {
    const head = el("div", "", "mcp-sw jsys-head");
    const mw = actButton("MASTER WARN", "sys.ecam", { button: "masterWarn" }, "ecam-mw");
    mw.dataset.lit = E.mw ? "red" : "";
    const mc = actButton("MASTER CAUT", "sys.ecam", { button: "masterCaut" }, "ecam-mc");
    mc.dataset.lit = E.mc ? "amber" : "";
    head.append(
      mw,
      mc,
      actButton("CLR", "sys.ecam", { button: "clr" }, "ecam-clr"),
      actButton("RCL", "sys.ecam", { button: "rcl" }, "ecam-rcl"),
      actButton("STS", "sys.ecam", { button: "sts" }, "ecam-sts"),
      actButton("EMER CANC", "sys.ecam", { button: "emerCanc" }, "ecam-emer"),
    );
    parts.push(head);
    const ew = el("div", "", "ecam-ew");
    ew.id = "ecam-ew";
    const left = el("div", "", "ecam-col");
    E.ew.forEach((r, i) => {
      const D = ecamAction(E.ew, i);
      let x: HTMLElement | undefined;
      if (D?.kind === "set") {
        // (found by its line's words, not its place: the list moves as lines are done — a press on the line read)
        x = actButton(L("FAIRE", "DO"), "sys.ecam", { line: i, text: r.t });
        x.classList.add("ecam-do");
        x.dataset.line = r.t.trim();
        x.title = D.what;
      } else if (D?.kind === "pilot") x = el("em", L("PILOTE", "PILOT"), "ecam-pilot");
      left.append(ecamLine(r, x));
    });
    if (!E.ew.length) left.append(el("span", L("Aucune alarme", "No warning"), "muted small"));
    const right = el("div", "", "ecam-col ecam-memo");
    for (const r of E.memo) right.append(ecamLine(r));
    ew.append(left, right);
    parts.push(ew);
    if (E.sts.left.length > 1 || E.sts.right.length) {
      const st = el("div", "", "ecam-ew ecam-sts");
      const a = el("div", "", "ecam-col"),
        b = el("div", "", "ecam-col ecam-memo");
      a.append(el("strong", "STATUS"));
      for (const r of E.sts.left) a.append(ecamLine(r));
      b.append(el("strong", "INOP SYS"));
      for (const r of E.sts.right) b.append(ecamLine(r));
      st.append(a, b);
      parts.push(st);
    }
    if (E.fails.length) {
      const f = el("div", "", "jsys-fails");
      f.append(el("span", L("Pannes", "Failures"), "seg-title"), ...E.fails.map((x) => el("span", x.name, "jsys-fail")));
      parts.push(f);
    }
  }
  const Dm = J?.dmg;
  if (Dm) {
    const card = el("div", "", "jsys-dmg");
    const names: Record<string, [string, string]> = {
      eng1: [L("Moteur 1", "Engine 1"), ""],
      eng2: [L("Moteur 2", "Engine 2"), ""],
      wingL: [L("Aile G", "Wing L"), ""],
      wingR: [L("Aile D", "Wing R"), ""],
      tail: [L("Empennage", "Tail"), ""],
      fin: [L("Dérive", "Fin"), ""],
      body: [L("Fuselage", "Body"), ""],
      gear: [L("Train", "Gear"), ""],
    };
    // (the A320's two engines; the F-35's one)
    const twin = !!E;
    const chip = (text: string, tone = "") => {
      const c = el("span", text, "jsys-chip");
      c.dataset.tone = tone;
      return c;
    };
    for (const [k, v] of Object.entries(Dm.hp)) {
      if (k === "eng2" && !twin) continue;
      const row = el("div", "", "jsys-zone");
      const bar = el("i", "", "jsys-bar");
      bar.style.setProperty("--f", String(Math.max(0, 1 - v)));
      bar.dataset.tone = v > 0.6 ? "red" : v > 0.25 ? "amber" : "green";
      row.append(el("span", names[k]?.[0] ?? k), bar, el("b", `${Math.round((1 - v) * 100)} %`));
      card.append(row);
    }
    const st = el("div", "", "mcp-sw jsys-fire");
    Dm.fire.forEach((on, i) => {
      if (i && !twin) return;
      st.append(
        chip(
          on ? L(`FEU MOT ${i + 1}`, `ENG ${i + 1} FIRE`) : Dm.out[i] ? L(`MOT ${i + 1} COUPÉ`, `ENG ${i + 1} OUT`) : `ENG ${i + 1} OK`,
          on ? "red" : Dm.out[i] ? "amber" : "green",
        ),
      );
    });
    st.append(
      chip(`${L("Bouteilles", "Bottles")} ${Dm.bottles}`),
      ...(Dm.leak > 0.01 ? [chip(`${L("Fuite", "Leak")} ${Dm.leak.toFixed(1)} kg/s`, "amber")] : []),
      ...(Dm.gearJammed ? [chip(L("Train bloqué", "Gear jammed"), "amber")] : []),
      actButton(L("Extincteur", "Extinguisher"), "sys.extinguish", {}, "jsys-ext"),
    );
    card.append(st);
    parts.push(card);
  }
  if (!parts.length) parts.push(el("p", L("Systèmes nominaux — aucun dégât.", "Systems nominal — no damage."), "muted small"));
  box.replaceChildren(...parts);
  syncActs();
}
// ---- the flight computer (PLAN-CREW-ACTIONS A4): a spacecraft's holds, autopilots, manoeuvres and missions
/** a select of choices (their value, their words) */
function choices(items: readonly string[], words: (k: string) => string, label: string, value?: string) {
  const s = document.createElement("select");
  s.setAttribute("aria-label", label);
  for (const v of items) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = words(v);
    s.append(o);
  }
  if (value) s.value = value;
  return s;
}
/** a popover of the flight computer's: its summary, its body */
function fcPop(title: string, body: HTMLElement[]) {
  const d = document.createElement("details");
  d.className = "pan-controls mcp-pop fc-pop";
  d.append(el("summary", title));
  const box = el("div");
  box.append(...body);
  d.append(box);
  return d;
}
/** the panel's boxes: one open at a time, over its buttons — never on them: on a phone an open one hid its neighbours (28 Dec 2026) —;
 *  a touch of the view or of the tabs folds it */
const openPops = () => document.querySelectorAll<HTMLDetailsElement>("details.pan-controls[open]");
function placePop(d: HTMLDetailsElement) {
  const box = d.querySelector<HTMLElement>(":scope > div");
  if (!box || !mcp.contains(d)) return;
  // (over the panel's first line)
  const top = mcp.getBoundingClientRect().top;
  box.style.top = "auto";
  box.style.bottom = `${Math.round(innerHeight - top + 6)}px`;
  box.style.maxHeight = `${Math.max(180, Math.round(top - 64))}px`;
  moreBelow(box);
  box.onscroll = () => moreBelow(box);
}
/** a box longer than its room says so at its foot, until its end is seen */
function moreBelow(box: HTMLElement) {
  box.toggleAttribute("data-more", box.scrollHeight - box.clientHeight - box.scrollTop > 12);
}
/** the view's controls longer than their row: their end faded until it is seen */
function moreAside() {
  const bar = $("view-controls");
  bar.toggleAttribute("data-more", bar.scrollWidth - bar.clientWidth - bar.scrollLeft > 12);
}
$("view-controls").addEventListener("scroll", moreAside, { passive: true });
new ResizeObserver(moreAside).observe($("view-controls"));
new MutationObserver(moreAside).observe($("view-controls"), { childList: true });
// (the tablet turned, the panel grown by a line: the open box follows)
new ResizeObserver(() => openPops().forEach(placePop)).observe(mcp);
addEventListener("resize", () => openPops().forEach(placePop));
document.addEventListener(
  "toggle",
  (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.open || !d.matches(".pan-controls")) return;
    for (const o of openPops()) if (o !== d && !o.contains(d)) o.open = false;
    placePop(d);
  },
  true,
);
document.addEventListener("pointerdown", (e) => {
  const at = e.target as Element | null;
  if (at?.closest(".stage, #views")) for (const o of openPops()) if (!o.contains(at)) o.open = false;
});
/** a manoeuvre's or a mission's figures back from the pilot's game, in a small card */
function fcCard(card: HTMLElement, r: { ok: boolean; msg: string; data?: Record<string, string | number | boolean> }) {
  const d = r.data ?? {};
  const rows: [string, string][] = [];
  if (typeof d.dvTotalMs === "number") rows.push(["Δv total", `${Math.round(d.dvTotalMs)} m/s`]);
  if (typeof d.burnsN === "number") rows.push([L("Combustions", "Burns"), String(d.burnsN)]);
  if (typeof d.burns1 === "string") rows.push([L("Première", "First"), d.burns1]);
  if (typeof d.executing === "boolean") rows.push([L("Exécution", "Executing"), d.executing ? L("en cours", "yes") : L("non", "no")]);
  card.replaceChildren(
    el("strong", r.ok ? L("Aperçu", "Preview") : L("Refusé", "Refused")),
    ...(r.msg ? [el("p", r.msg)] : []),
    ...rows.map(([k, v]) => {
      const row = el("div", "", "fc-row");
      row.append(el("span", k), el("b", v));
      return row;
    }),
  );
  card.dataset.state = r.ok ? "ok" : "ko";
}
function buildFc() {
  mcp.replaceChildren();
  mcp.dataset.kind = "space";
  const field = (label: string, ph = "", type = "text") => {
    const i = document.createElement("input");
    i.type = type;
    i.placeholder = ph;
    i.setAttribute("aria-label", label);
    return i;
  };
  const num = (i: HTMLInputElement) => (i.value.trim() === "" ? undefined : Number(i.value));
  // the hold
  const hold = choices(
    HOLDS,
    (k) => (k === "none" ? L("Aucune", "None") : Lp(holdWords(k))),
    L("Tenue d'attitude", "Attitude hold"),
    "prograde",
  );
  // the autopilot (a site to land on or enter for, an orbit to take off to)
  // (a craft that never lands — the Endurance —: no landing, no take-off, no entry, no hover)
  const lands = snapNow()?.craft?.lands !== false;
  const autos = AUTOS.filter((k) => lands || !["land", "takeoff", "entry", "hover"].includes(k));
  const auto = choices(autos, (k) => (k === "none" ? L("Aucun", "None") : Lp(autoWords(k))), L("Autopilote", "Autopilot"), "circularize");
  const site = field(L("Site d'atterrissage ou de rentrée", "Landing or entry site"), L("site (atterrir, rentrée)", "site (land, entry)"));
  const upAlt = field(
    L("Altitude d'orbite au décollage (km)", "Orbit altitude for the take-off (km)"),
    L("orbite km", "orbit km"),
    "number",
  );
  // the manoeuvre and its card
  const op = choices(MANEUVERS, (k) => Lp(maneuverWords(k)), L("Manœuvre", "Manoeuvre"), "circularize");
  const when: Record<string, [string, string]> = {
    now: ["maintenant", "now"],
    pe: ["au périgée", "at periapsis"],
    ap: ["à l'apogée", "at apoapsis"],
  };
  const where = choices(["now", "pe", "ap"], (k) => L(...when[k]!), L("Quand", "When"));
  const mAlt = field(L("Altitude visée (km)", "Target altitude (km)"), L("altitude km", "altitude km"), "number");
  const mInc = field(L("Inclinaison visée (°)", "Target inclination (°)"), L("inclinaison °", "inclination °"), "number");
  const mCard = el("div", "", "fc-card");
  const maneuver = (execute: boolean): Args => ({
    op: op.value,
    where: where.value,
    ...(num(mAlt) !== undefined ? { altKm: num(mAlt) } : {}),
    ...(num(mInc) !== undefined ? { incDeg: num(mInc) } : {}),
    execute,
  });
  // the mission and its card
  const target = field(
    L("Destination de la mission", "The mission's destination"),
    L("Lune, Mars, SE-L2, JWST, ISS…", "Moon, Mars, SE-L2, JWST, ISS…"),
  );
  const arr: Record<string, [string, string]> = {
    orbit: ["mise en orbite", "orbit insertion"],
    halo: ["orbite Halo (JWST)", "Halo orbit (JWST)"],
    station: ["point fixe (Lagrange)", "Lagrange hold"],
    flyby: ["survol", "flyby"],
    freeReturn: ["retour libre", "free return"],
  };
  const arrival = choices(["orbit", "halo", "station", "flyby", "freeReturn"], (k) => L(...arr[k]!), L("Arrivée", "Arrival"));
  const sCard = el("div", "", "fc-card");
  const mission = (execute: boolean): Args => ({ target: target.value.trim().slice(0, 32), arrival: arrival.value, execute });
  // the target (sp.target: a body, a Lagrange point, JWST, the station, a craft of the room by its name)
  const tgt = field(L("Cible", "Target"), L("Lune, SE-L2, EM-L4, JWST, ISS…", "Moon, SE-L2, EM-L4, JWST, ISS…"));
  // the systems (X3 · K6): each failure's checklist, its steps ticked here as on the pilot's tablet, its action once
  // all are — rebuilt as the pilot's figures change (syncSys)
  const sys = el("div", "", "fc-sys");
  sys.id = "fc-sys";
  // the fleet: the room's other pilots, three orders each (rebuilt as the roster changes — syncFleet)
  const fleetBox = el("div", "", "fc-fleet");
  fleetBox.id = "fc-fleet";
  const pops: Record<string, HTMLElement> = {
    hold: fcPop(L("Tenue", "Hold"), [hold, actButton(L("Tenir", "Hold"), "sp.hold", () => ({ direction: hold.value }), "fc-hold")]),
    auto: fcPop(L("Autopilote", "Autopilot"), [
      auto,
      site,
      upAlt,
      actButton(
        L("Engager", "Engage"),
        "sp.auto",
        () => ({
          mode: auto.value,
          ...(site.value.trim() ? { site: site.value.trim().slice(0, 40) } : {}),
          ...(num(upAlt) !== undefined ? { altKm: num(upAlt) } : {}),
        }),
        "fc-auto",
      ),
    ]),
    maneuver: fcPop(L("Manœuvre", "Manoeuvre"), [
      op,
      where,
      mAlt,
      mInc,
      actButton(
        L("Aperçu", "Preview"),
        "sp.maneuver",
        () => maneuver(false),
        "fc-preview",
        (_ok, r) => fcCard(mCard, r),
      ),
      actButton(
        L("Exécuter", "Execute"),
        "sp.maneuver",
        () => maneuver(true),
        "fc-execute",
        (_ok, r) => fcCard(mCard, r),
      ),
      mCard,
    ]),
    mission: fcPop("Mission", [
      target,
      arrival,
      actButton(
        L("Aperçu", "Preview"),
        "sp.mission",
        () => mission(false),
        "fc-mission-preview",
        (_ok, r) => fcCard(sCard, r),
      ),
      actButton(
        L("Lancer", "Launch"),
        "sp.mission",
        () => mission(true),
        "fc-mission",
        (_ok, r) => fcCard(sCard, r),
      ),
      sCard,
    ]),
    plan: fcPop("Plan", [
      actButton(L("Exécuter le plan", "Execute the plan"), "sp.plan", { action: "execute" }, "fc-plan-run"),
      actButton(L("Effacer le plan", "Clear the plan"), "sp.plan", { action: "clear" }, "fc-plan-clear"),
    ]),
    target: fcPop(L("Cible", "Target"), [
      tgt,
      actButton(L("Prendre pour cible", "Take as target"), "sp.target", () => ({ name: tgt.value.trim().slice(0, 32) }), "fc-target"),
    ]),
    dock: fcPop(L("Amarrage", "Docking"), [
      actButton(L("Maintien à poste", "Station keeping"), "sp.dock", { action: "keep" }, "fc-keep"),
      actButton(L("Désamarrer", "Undock"), "sp.dock", { action: "undock" }, "fc-undock"),
      actButton(L("Faire le plein", "Refuel"), "sp.dock", { action: "refuel" }, "fc-refuel"),
      actButton(L("Mode RCS", "RCS mode"), "sp.dock", { action: "rcs" }, "fc-rcs"),
    ]),
    systems: fcPop(L("Systèmes", "Systems"), [sys]),
    // (the room's fleet — N1: another pilot's spacecraft asked to come to ours, hold on it, dock to it)
    fleet: fcPop(L("Flotte", "Fleet"), [fleetBox]),
    ...(lands
      ? {
          // (the powered descent: the hover, the landing to a point, the point moved 100 m at a time — the LPD)
          descent: fcPop(L("Descente", "Descent"), [
            actButton(L("Stationnaire", "Hover"), "sp.auto", { mode: "hover" }, "fc-hover"),
            actButton(L("Atterrir ici", "Land here"), "sp.auto", { mode: "land" }, "fc-land"),
            el("span", L("Point d’atterrissage (LPD) :", "Landing point (LPD):"), "seg-title"),
            actButton(L("▲ 100 m devant", "▲ 100 m ahead"), "sp.lpd", { fwd: 100, right: 0 }, "fc-lpd-fwd"),
            actButton(L("▼ 100 m derrière", "▼ 100 m back"), "sp.lpd", { fwd: -100, right: 0 }, "fc-lpd-back"),
            actButton(L("◄ 100 m à gauche", "◄ 100 m left"), "sp.lpd", { fwd: 0, right: -100 }, "fc-lpd-left"),
            actButton(L("► 100 m à droite", "► 100 m right"), "sp.lpd", { fwd: 0, right: 100 }, "fc-lpd-right"),
          ]),
        }
      : {}),
    ...(snapNow()?.craft?.ring
      ? {
          ring: fcPop(L("Anneau", "Ring"), [
            actButton(L("Anneau −", "Ring −"), "sp.ring", { dir: -1 }, "fc-ring-down"),
            actButton(L("Anneau +", "Ring +"), "sp.ring", { dir: 1 }, "fc-ring-up"),
          ]),
        }
      : {}),
  };
  // (the station's own first — PLAN-VAISSEAUX K6: FIDO the trajectory's, GUIDO the attitude's, EECOM the systems')
  const order: Record<StationId, string[]> = {
    copilot: ["hold", "auto", "descent", "maneuver", "plan", "dock", "target", "mission", "systems", "ring", "fleet"],
    nav: ["maneuver", "mission", "plan", "target", "hold", "auto", "descent", "dock", "systems", "ring", "fleet"],
    engineer: ["systems", "ring", "dock", "hold", "auto", "descent", "maneuver", "plan", "target", "mission", "fleet"],
    weapons: ["target", "dock", "hold", "auto", "descent", "maneuver", "plan", "mission", "systems", "ring", "fleet"],
    fleet: ["fleet", "target", "hold", "auto", "descent", "maneuver", "plan", "mission", "dock", "systems", "ring"],
    radio: ["hold", "auto", "plan", "mission", "descent", "maneuver", "dock", "target", "systems", "ring", "fleet"],
    flight: ["auto", "descent", "hold", "maneuver", "mission", "plan", "dock", "fleet", "systems", "target", "ring"],
    fido: ["maneuver", "mission", "plan", "target", "auto", "descent", "hold", "dock", "systems", "ring", "fleet"],
    guido: ["hold", "auto", "descent", "dock", "target", "fleet", "maneuver", "plan", "mission", "systems", "ring"],
    eecom: ["systems", "ring", "dock", "hold", "auto", "descent", "maneuver", "plan", "mission", "target", "fleet"],
    capcom: ["hold", "auto", "descent", "plan", "dock", "fleet", "systems", "maneuver", "mission", "target", "ring"],
  };
  // (a Lander low over a ground: its descent first, whatever the station)
  const desc = !!snapNow()?.desc && snapNow()?.craft?.id === "lander";
  const sw = el("div", "", "mcp-sw");
  // (the craft's own first of all: the Shuttle's « by itself »)
  for (const b of Object.values(views.part?.pops?.(host) ?? {})) sw.append(b);
  const keys = (desc ? ["descent", ...order[station.id].filter((k) => k !== "descent")] : order[station.id]).filter((k) => pops[k]);
  keys.forEach((k, i) => {
    if (i === 0) pops[k]!.classList.add("featured");
    sw.append(pops[k]!);
  });
  sw.append(actButton(L("Relâcher", "Release"), "sp.release", {}, "fc-release"));
  mcp.append(sw);
  sysKey = fleetKey = "";
  syncSys();
  syncFleet();
  syncActs();
}

/** the Fleet pop's pilots (N1): every other pilot of the room, its craft, the three orders to it — said from ours */
let fleetKey = "";
function syncFleet() {
  const box = document.getElementById("fc-fleet");
  if (!box) return;
  const me = model.selected;
  const others = model.crafts().filter((c) => c.member.slot !== me);
  const key = JSON.stringify([lang(), others.map((c) => [c.member.slot, c.member.name, c.snapshot?.craft?.id])]);
  steady(box).sync();
  if (key === fleetKey) return;
  fleetKey = key;
  if (!others.length) {
    steady(box).set([["", el("p", L("Aucun autre pilote dans la salle.", "No other pilot in the room."), "muted small")]], lang());
    return;
  }
  const W: [string, string, string][] = [
    ["come", "Rejoins-moi", "Come to me"],
    ["hold", "Maintiens-toi sur moi", "Hold on me"],
    ["dock", "Amarre-toi à moi", "Dock to me"],
  ];
  steady(box).set(
    others.map((c): [string, HTMLElement] => {
      const card = el("div", "", "fc-card");
      card.append(el("strong", `${c.member.name}${c.snapshot?.craft ? ` · ${c.snapshot.craft.name}` : ""}`));
      for (const [o, fr, en] of W)
        card.append(
          actButton(
            L(fr, en),
            "sp.fleet",
            { order: o, slot: c.member.slot, name: c.member.name.slice(0, 16) },
            `fleet-${o}-${c.member.slot}`,
          ),
        );
      return [String(c.member.slot), card];
    }),
    lang(),
  );
  syncActs();
}

/** a failure's action held back, and why: its repair under way, its checklist not done */
function sysHeld(b: HTMLElement, fixing: boolean, done: boolean) {
  const why = fixing
    ? L("Réparation en cours", "Repair under way")
    : done
      ? ""
      : L("La checklist d'abord : toutes les étapes cochées", "The checklist first: every step ticked");
  if ((b.dataset.held ?? "") === why) return;
  if (why) b.dataset.held = why;
  else delete b.dataset.held;
  syncActs();
}
/** the Systems pop's failures and their checklists from the pilot's figures (K6), rebuilt when they change */
let sysKey = "";
function syncSys() {
  const box = document.getElementById("fc-sys");
  if (!box) return;
  const F = snapNow()?.sysx?.failures ?? [];
  // (built once a failure comes, goes or is under repair; a step ticked — here, on the pilot's tablet — is shown in place: built again
  // under the finger, the step touched just after was lost — 28 Dec 2026)
  const key = JSON.stringify([lang(), F.map((f) => [f.kind, f.fixing])]);
  steady(box).sync();
  if (key === sysKey) {
    for (const f of F) {
      const ticks = new Set(f.ticks ?? []);
      const steps = [...box.querySelectorAll<HTMLInputElement>(`[data-testid^="sys-step-${f.kind}-"]`)];
      // (just ticked here: as the finger left it until the pilot's figures come back, the light's time counted)
      const wait = 1500 + 2000 * (model.selected !== null ? model.linkOf(model.selected).delay : 0);
      steps.forEach((cb, i) => {
        if (performance.now() - Number(cb.dataset.at ?? Number.NEGATIVE_INFINITY) > wait) cb.checked = ticks.has(i);
      });
      const b = document.getElementById(`sys-fix-${f.kind}`);
      if (b) sysHeld(b, f.fixing, ticks.size >= steps.length);
    }
    return;
  }
  sysKey = key;
  if (!F.length) {
    steady(box).set([["", el("p", L("Aucune panne — systèmes nominaux.", "No failure — systems nominal."), "muted small")]], lang());
    return;
  }
  steady(box).set(
    F.map((f): [string, HTMLElement] => {
      const cl = checklistOf(f.kind);
      const card = el("div", "", "fc-card");
      card.append(el("strong", cl?.title ?? f.kind));
      const ticks = new Set(f.ticks ?? []);
      (cl?.steps ?? []).forEach((st, i) => {
        const lab = document.createElement("label");
        lab.className = "fc-step";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = ticks.has(i);
        cb.dataset.testid = `sys-step-${f.kind}-${i}`;
        cb.addEventListener("change", () => {
          cb.dataset.at = String(performance.now());
          void fire(null, "sys.step", { kind: f.kind, step: i, on: cb.checked }, (ok) => {
            if (!ok) delete cb.dataset.at;
          });
        });
        lab.append(cb, document.createTextNode(` ${st}`));
        card.append(lab);
      });
      const all = (cl?.steps ?? []).every((_, i) => ticks.has(i));
      const b = actButton(
        f.fixing ? L("En cours…", "Under way…") : (cl?.action ?? "Action"),
        "sys.fix",
        { kind: f.kind },
        `sys-fix-${f.kind}`,
      );
      sysHeld(b, f.fixing, all);
      card.append(b);
      return [f.kind, card];
    }),
    lang(),
  );
  syncActs();
}

/** the selectors' windows: the pending turn in white, the pilot's selected in cyan, none in grey */
function syncMcp() {
  if (mcp.hidden) return;
  syncLever();
  if (mcp.dataset.kind === "a320") return syncFcu();
  if (mcp.dataset.kind === "jsys") return syncJsys();
  // (a craft's own panel keeps itself — craft/ —: its selectors are not an aeroplane's)
  if (mcp.dataset.kind === "craft") return;
  const u = unitsOf(views.units);
  const agl = mcp.querySelector<HTMLInputElement>(".mcp-agl");
  if (agl && agl.dataset.sys !== u.sys && document.activeElement !== agl) {
    agl.dataset.sys = u.sys;
    agl.value = String(Math.round(u.alt(Number(agl.dataset.si) || 150)));
    agl.title = `${L("Hauteur du suivi de terrain", "Terrain following's height")} (${u.altName.toLowerCase()})`;
    agl.setAttribute("aria-label", agl.title);
  }
  const now = mcpNow();
  const a = snapNow()?.auto;
  const recent = performance.now() - pend.at < 2500;
  for (const box of mcp.querySelectorAll<HTMLElement>(".knob")) {
    const key = box.dataset.key as "alt" | "hdg" | "spd";
    const out = box.querySelector("output")!;
    const v = now[key];
    out.textContent =
      key === "hdg"
        ? String(Math.round(v) % 360).padStart(3, "0")
        : key === "alt"
          ? Math.round(u.alt(v)).toLocaleString(locale())
          : String(Math.round(u.spd(v)));
    const selected = key === "alt" ? a?.alt != null : key === "hdg" ? a?.hdg != null : a?.spd != null;
    out.dataset.state = recent && pend[key] !== undefined ? "turning" : selected ? "selected" : "off";
  }
}

/** the board: the lock's state and the journal of the orders the pilot followed answered */
function board() {
  const own = model.own();
  const caps = own?.snapshot?.caps;
  const state = !net.room || !own ? "" : !caps ? "read" : caps.on ? "actions" : "locked";
  const s = $("act-state");
  s.textContent =
    state === "actions" ? "ACTIONS ✓" : state === "locked" ? L("VERROUILLÉ", "LOCKED") : state ? L("LECTURE", "READ ONLY") : "";
  s.dataset.state = state;
  $("crew-lock").textContent = !own
    ? L("Aucun pilote suivi.", "No pilot followed.")
    : !caps
      ? L("Ce simulateur ne reçoit pas d'ordres : instruments en lecture seule.", "This simulator takes no orders: instruments read only.")
      : caps.on
        ? L(
            `Vous pouvez agir à bord de ${own.member.name} — tout sauf piloter.`,
            `You can act aboard ${own.member.name}'s craft — anything but fly.`,
          )
        : L(`${own.member.name} a verrouillé les actions de l'équipage.`, `${own.member.name} has locked the crew's actions.`);
  const list = $("board");
  const key = JSON.stringify(actions.board.slice(0, 12).map((l) => [l.at, l.ok]));
  if (list.dataset.key !== key) {
    list.dataset.key = key;
    list.replaceChildren(
      ...actions.board.slice(0, 12).map((l) => {
        const li = el("li", "", l.ok ? "ok" : "ko");
        const time = new Date(l.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        li.append(el("time", time), el("strong", l.who), el("span", l.what), ...(l.ok ? [] : [el("em", l.msg || L("refusé", "refused"))]));
        return li;
      }),
    );
    if (!actions.board.length) list.append(el("li", L("Aucun ordre pour l'instant.", "No order yet."), "empty"));
  }
  syncActs();
}

/** a station aboard: the pilot followed asked once for his agreement (a pilot who asks for it — caps.hold) */
function askAboard() {
  const to = model.selected;
  // (a spacecraft's alone — an aircraft has no light's time to the ground: nothing to agree to)
  if (station.place !== "aboard" || to === null || !net.room || !model.holds(to) || model.aboardWith(to) || aboardAsked.has(to)) return;
  if (model.crafts().find((c) => c.member.slot === to)?.snapshot?.craft?.kind !== "spacecraft") return;
  aboardAsked.set(to, "asked");
  net.event({ kind: "crew-aboard", v: 1, to, station: `${station.call} · ${Lp(station.title)}`, call: station.call, post: station.title });
  notice(L("Demande au pilote : à bord", "Asked the pilot: aboard"));
}
net.on("event", ({ from, ev }) => {
  if (ev.kind !== "crew-aboard-ok" || (ev as { to?: unknown }).to !== net.room?.slot) return;
  const ok = (ev as { ok?: unknown }).ok === true;
  aboardAsked.set(from, ok ? "yes" : "no");
  notice(
    ok
      ? L("Le pilote vous prend à bord : en direct", "The pilot takes you aboard: live")
      : L("Le pilote refuse : vous restez au sol", "The pilot refuses: you stay on the ground"),
  );
  syncBadge();
});
net.on("room", () => aboardAsked.clear());

/** the message to the pilot (K5): live aboard; the light's time late from the ground; behind the wormhole recorded,
 *  delivered (its age with it) when the link comes back */
function sendMessage(text: string) {
  const to = model.selected;
  if (!net.room || to === null) return notice(L("Aucun pilote suivi.", "No pilot followed."));
  const link = model.linkOf(to);
  if (link.cut) {
    outbox.record(text, Date.now());
    notice(L("Message enregistré : il partira au retour de la liaison.", "Message recorded: it will go when the link comes back."));
  } else {
    const go = () => net.event({ kind: "crew-msg", v: 1, to, text, rec: 0 });
    // (a pilot who holds the ground's messages himself: sent at once — an older one: delayed here)
    if (link.delay > 0 && !model.holds(to)) setTimeout(go, link.delay * 1000);
    else go();
    notice(
      link.delay > 0
        ? L(`Message envoyé : il arrive dans ${dur(link.delay)}.`, `Message sent: it arrives in ${dur(link.delay)}.`)
        : L("Message envoyé.", "Message sent."),
    );
  }
  syncMessages();
}
function syncMessages() {
  const to = model.selected;
  const link = to !== null ? model.linkOf(to) : { delay: 0, cut: false };
  // (the link back: the recorded ones sent, each its age)
  if (!link.cut && outbox.waiting.length && net.room && to !== null)
    for (const m of outbox.flush()) net.event({ kind: "crew-msg", v: 1, to, text: m.text, rec: Math.round((Date.now() - m.at) / 1000) });
  $("msg-state").textContent = link.cut
    ? L(
        `Liaison coupée (trou de ver) · ${outbox.waiting.length} message(s) enregistré(s)`,
        `Link cut (wormhole) · ${outbox.waiting.length} message(s) recorded`,
      )
    : station.place === "ground" && link.delay >= 0.5
      ? L(
          `Délai lumière ${dur(link.delay)} aller · ${dur(2 * link.delay)} aller-retour`,
          `Light delay ${dur(link.delay)} one way · ${dur(2 * link.delay)} round trip`,
        )
      : station.place === "ground"
        ? L("Liaison directe", "Direct link")
        : L("À bord : en direct", "Aboard: live");
}
$("msg-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const i = $<HTMLInputElement>("msg-text");
  const text = i.value.trim();
  if (!text) return;
  sendMessage(text);
  i.value = "";
});

/** (CK1) the aircraft's flight phase last seen (null: none yet), whether the view follows it (this tablet's choice) */
let lastPhase: FlightPhase | null = null;
let autoView = store.get("kerr.crew.autoView") !== "0";
const PHASE_NAME: Record<FlightPhase, () => string> = {
  ground: () => L("SOL", "GROUND"),
  takeoff: () => L("DÉCOLLAGE", "TAKE-OFF"),
  cruise: () => L("CROISIÈRE", "CRUISE"),
  combat: () => L("COMBAT", "COMBAT"),
  approach: () => L("APPROCHE", "APPROACH"),
};
/** (CK1) A snapshot's phase: changed — the post's view for it shown, if the view follows the phase (the crew's own choice kept until the
 *  next change); the first seen only noted (a reload keeps its view). */
function phaseStep(s: Parameters<typeof phaseOf>[0]) {
  if (profile !== "jet" || !s) return;
  const ph = phaseOf(s);
  if (ph === lastPhase) return;
  const first = lastPhase === null;
  lastPhase = ph;
  const v = phaseView(station.id, ph);
  const have = [...$("views").querySelectorAll<HTMLElement>("button[data-view]")].map((b) => b.dataset.view);
  // (an exercise read, begun, left in the School view: its phases do not take the crew out of it)
  if (!first && autoView && v && have.includes(v) && views.view !== v && views.view !== "school") setView(v);
  autoButton();
}
/** (CK1) the AUTO chip at the views' end: the view following the phase, or the crew's alone */
function autoButton() {
  let b = document.querySelector<HTMLButtonElement>("#views [data-testid=crew-auto]");
  if (profile !== "jet") {
    b?.remove();
    return;
  }
  if (!b) {
    b = button("", () => {
      autoView = !autoView;
      store.set("kerr.crew.autoView", autoView ? "1" : "0");
      if (autoView && lastPhase) {
        const v = phaseView(station.id, lastPhase);
        if (v) setView(v);
      }
      autoButton();
      syncBadge();
    });
    b.dataset.testid = "crew-auto";
    b.classList.add("auto-chip");
    $("views").append(b);
  }
  b.textContent = `${L("AUTO", "AUTO")} · ${lastPhase ? PHASE_NAME[lastPhase]() : "—"}`;
  b.classList.toggle("active", autoView);
  b.setAttribute("aria-pressed", String(autoView));
}

/** since when the pilot followed has sent nothing [ms] (a room just joined: his first figures are on their way) */
let silentFrom = 0;
function refresh() {
  // (an alarm waits for no finger, but one on it)
  if (press.holds()) return void (press.within($("alerts")) || alerts(model.own()));
  deck.sync();
  const room = net.room,
    crafts = model.crafts(),
    own = model.own(crafts);
  $("connection").textContent =
    net.status === "offline"
      ? L("Reconnexion…", "Reconnecting…")
      : room
        ? `${room.code} · ${room.members.length}/8`
        : L("Hors connexion", "Offline");
  $("status-dot").className = room && net.status === "online" ? "online" : "";
  $("room-button").textContent = room ? L("Salle", "Room") : L("Rejoindre", "Join");
  const pk = JSON.stringify([model.selected, room?.members]);
  if (pk !== pilotKey) {
    pilotKey = pk;
    pilot.replaceChildren();
    for (const m of room?.members ?? [])
      if (m.role === "pilot") {
        const o = document.createElement("option");
        o.value = String(m.slot);
        o.textContent = m.name;
        o.selected = m.slot === model.selected;
        pilot.append(o);
      }
    if (!pilot.options.length) {
      const o = document.createElement("option");
      o.textContent = L("En attente d’un pilote", "Waiting for a pilot");
      pilot.append(o);
    }
  }
  setProfile(profileNow(own, profile));
  phaseStep(own?.snapshot ?? null);
  askAboard();
  syncBadge();
  syncMessages();
  tiles(own);
  alerts(own);
  board();
  syncMcpKind();
  syncMcp();
  syncSys();
  syncFleet();
  const followed = room?.members.find((m) => m.slot === model.selected);
  // (no craft heard at all: nobody is « followed » any more — the room's pilot, silent, is still named)
  const quiet = followed ?? room?.members.find((m) => m.role === "pilot");
  if (own || !quiet) silentFrom = Date.now();
  $("pilot-dot").style.background = followed?.colour ?? "#4d606b";
  $("freshness").textContent =
    net.status === "offline"
      ? L("Connexion interrompue", "Connection lost")
      : !own
        ? // (nobody to follow, or a pilot whose game has nothing to send)
          !quiet || Date.now() - silentFrom < 4000
          ? L("En attente de données", "Waiting for data")
          : L(
              `${quiet.name} n’envoie rien : pas d’appareil piloté, ou jeu en pause`,
              `Nothing from ${quiet.name}: no craft flown, or the game paused`,
            )
        : model.selected !== null && model.linkOf(model.selected).cut
          ? L("Liaison coupée — derrière le trou de ver : son dernier mot", "Link cut — behind the wormhole: its last word")
          : own.age > 3
            ? own.age > 12
              ? L(
                  `Rien depuis ${dur(own.age)} : appareil quitté, ou jeu en pause`,
                  `Nothing for ${dur(own.age)}: the craft left, or the game paused`,
                )
              : L(`Position ancienne · ${Math.round(own.age)} s`, `Old position · ${Math.round(own.age)} s`)
            : own.snapshot?.held
              ? L(
                  "Tenu par son pilote automatique : le pilote suit un autre joueur",
                  "Flown by its autopilot: the pilot is following another player",
                )
              : own.snapshot
                ? model.selected !== null && model.linkOf(model.selected).delay >= 0.5
                  ? L(
                      `Mesures du pilote · différées de ${dur(model.linkOf(model.selected).delay)} (lumière)`,
                      `The pilot's measures · ${dur(model.linkOf(model.selected).delay)} late (light)`,
                    )
                  : L("Mesures du pilote · direct", "The pilot's measures · live")
                : L(
                    "Position seule · appareil laissé par son pilote, ou film en cours",
                    "Position only · the craft left by its pilot, or a film running",
                  );
  $("freshness").classList.toggle("stale", net.status === "offline" || (!!own && own.age > 3));
  const rk = JSON.stringify(room?.members);
  if (rk !== rosterKey) {
    rosterKey = rk;
    const members = $("members");
    members.replaceChildren();
    for (const m of room?.members ?? []) {
      const row = el("div", "", "member");
      row.dataset.slot = String(m.slot);
      row.style.setProperty("--member", /^#[\da-f]{6}$/i.test(m.colour) ? m.colour : "#89dce5");
      const title = el("div", "", "member-title");
      title.append(el("span", "", "member-dot"), el("strong", m.name));
      row.append(
        title,
        el(
          "small",
          m.role === "pilot" ? L("Pilote", "Pilot") : m.role === "instruments" ? L("Équipage", "Crew") : L("Spectateur", "Spectator"),
        ),
      );
      if (m.slot !== room?.slot) {
        const actions = el("div", "", "member-actions");
        if (m.role === "pilot")
          actions.append(
            button(L("Suivre", "Follow"), () => {
              select(m.slot);
              showCrew(false);
            }),
          );
        const mute = button(radio.isMuted(m.slot) ? L("Rétablir", "Unmute") : L("Couper", "Mute"), () => {
          const muted = radio.mute(m.slot);
          mute.textContent = muted ? L("Rétablir", "Unmute") : L("Couper", "Mute");
          mute.setAttribute("aria-pressed", String(muted));
        });
        mute.setAttribute("aria-pressed", String(radio.isMuted(m.slot)));
        mute.setAttribute("aria-label", L(`Couper le son de ${m.name}`, `Mute ${m.name}`));
        actions.append(mute);
        row.append(actions);
        const vol = document.createElement("input");
        vol.type = "range";
        vol.min = "0";
        vol.max = "100";
        vol.value = String(radio.volume(m.slot) * 100);
        vol.setAttribute("aria-label", L(`Volume de ${m.name}`, `${m.name}'s volume`));
        vol.addEventListener("input", () => radio.volume(m.slot, Number(vol.value) / 100));
        const label = el("label", "Volume", "volume-label");
        label.append(vol);
        row.append(label);
      }
      row.append(el("small", "", "member-distance"));
      members.append(row);
    }
    if (!room) members.append(el("p", L("Rejoignez une salle pour voir son équipage.", "Join a room to see its crew."), "muted"));
  }
  const contacts = model.contacts();
  const count = (k: (c: (typeof contacts)[number]) => boolean) => String(contacts.filter(k).length);
  const summary: [string, string][] = [
    [L("Joueurs", "Players"), String(crafts.length)],
    [L("Avions", "Aircraft"), count((c) => c.kind === "air")],
    [L("Navires", "Ships"), count((c) => c.kind === "sea")],
  ];
  const sk = JSON.stringify(summary);
  if ($("traffic-summary").dataset.key !== sk) {
    $("traffic-summary").dataset.key = sk;
    $("traffic-summary").replaceChildren(
      ...summary.map(([k, v]) => {
        const d = el("div");
        d.append(el("strong", v), el("small", k));
        return d;
      }),
    );
  }
  for (const row of $("members").querySelectorAll<HTMLElement>(".member")) {
    const slot = Number(row.dataset.slot);
    row.classList.toggle("followed", slot === model.selected);
    row.classList.toggle("speaking", slot === room?.slot ? radio.gate.active : radio.speaking(slot));
    const craft = crafts.find((c) => c.member.slot === slot);
    const r = own && craft ? relative(own, craft) : null;
    row.querySelector(".member-distance")!.textContent = craft
      ? `${craft.kind.toUpperCase()}${r ? ` · ${valueText(r.distance / 1000)} km` : ""}${craft.age > 3 ? ` · ${L("signal ancien", "old signal")}` : ""}`
      : "";
  }
  $("network-details").textContent = room
    ? L(
        `Aller-retour ${Math.round(net.clock.rtt)} ms · Temps ×${valueText(net.roomWarp())} · ${net.mesh?.peers.size ?? 0} liens WebRTC`,
        `Round trip ${Math.round(net.clock.rtt)} ms · Time ×${valueText(net.roomWarp())} · ${net.mesh?.peers.size ?? 0} WebRTC links`,
      )
    : "";
  syncRadio();
  radio.sync();
  const listBox = $("contact-list");
  if (listBox) {
    const sensor = views.sensor && views.view !== "dash";
    const g = own?.geo;
    const near = g
      ? [...contacts].sort((x, y) => Math.hypot(x.lat - g.lat, x.lon - g.lon) - Math.hypot(y.lat - g.lat, y.lon - g.lon)).slice(0, 24)
      : [];
    // (« Capteur »: the pilot's picture's tracks his sensors hold — RD6 —, by threat then distance; an older pilot's
    // radar list without one)
    const rank = (c: (typeof contacts)[number]) =>
      c.locked ? 0 : c.msl?.target === "own" ? 1 : c.kind === "missile" ? 2 : c.side === "hostile" || c.iff === "hostile" ? 3 : 4;
    const sensed = contacts
      .filter((c) => (c.sensors ?? 0) !== 0 && c.state !== "truth")
      .sort((a, b) => rank(a) - rank(b) || (g ? Math.hypot(a.lat - g.lat, a.lon - g.lon) - Math.hypot(b.lat - g.lat, b.lon - g.lon) : 0))
      .slice(0, 24);
    const items = sensor
      ? own?.snapshot?.pic
        ? sensed.map((c) => ({ id: c.id, name: `${c.locked ? "◉ " : ""}${c.name}`, slot: -1 }))
        : (own?.snapshot?.radar?.contacts ?? []).map((p) => ({ id: p.id, name: p.name, slot: -1 }))
      : [
          ...crafts.filter((c) => c !== own).map((c) => ({ id: "", name: `✈ ${c.member.name}`, slot: c.member.slot })),
          ...near.map((c) => ({
            id: c.id,
            name: `${c.kind === "sea" ? "⛴" : c.kind === "ground" ? "◆" : c.kind === "missile" ? "➶" : c.kind === "decoy" ? "✶" : "◇"} ${c.name}`,
            slot: -1,
          })),
        ];
    const signature = JSON.stringify([sensor, items]);
    steady(listBox).sync();
    if (listBox.dataset.signature !== signature) {
      listBox.dataset.signature = signature;
      const none = sensor
        ? L("Aucune piste reçue du pilote.", "No track received from the pilot.")
        : L("Aucun joueur ni trafic reçu.", "No player nor traffic received.");
      steady(listBox).set(
        items.length
          ? items.map((item): [string, HTMLElement] => [
              item.slot >= 0 ? `slot:${item.slot}` : item.id,
              button(item.name, () => {
                if (item.slot >= 0) select(item.slot);
                else views.onContact(item.id);
              }),
            ])
          : [["", el("p", none, "muted")]],
        `${lang()}:${sensor}:${model.selected}`,
      );
    }
  }
  const paint = JSON.stringify(crafts.map((c) => [c.member.slot, c.sample.seq, c.snapshot?.t, Math.floor(c.age)]));
  if (!document.hidden && painted !== paint) {
    painted = paint;
    views.request();
  }
}
const SIDES: Record<string, [string, string]> = {
  traffic: ["trafic réel", "real traffic"],
  hostile: ["hostile", "hostile"],
  friend: ["ami", "friend"],
  neutral: ["neutre", "neutral"],
  dead: ["détruit", "destroyed"],
  carrier: ["porte-avions", "carrier"],
};
// ---- the context menu (PLAN-CREW-ACTIONS A2): a waypoint, the ground, a contact touched — what can be ordered there
const stage = document.querySelector<HTMLElement>(".stage")!;
let menuEl: HTMLElement | null = null;
function closeMenu() {
  menuEl?.remove();
  menuEl = null;
  if (views.marker) {
    views.marker = null;
    views.request();
  }
}
/** a small menu where the finger touched, kept inside the view; the next touch elsewhere closes it */
function menu(x: number, y: number, title: string, sub: string, items: HTMLElement[]) {
  // (the crosshair just set for this menu kept: only the menu before goes)
  const keep = views.marker;
  closeMenu();
  views.marker = keep;
  const m = el("div", "", "ctx-menu");
  m.setAttribute("role", "menu");
  m.setAttribute("aria-label", title);
  const head = el("div", "", "ctx-head");
  head.append(el("strong", title), ...(sub ? [el("small", sub)] : []));
  const close = button("✕", closeMenu);
  close.className = "ctx-close";
  close.setAttribute("aria-label", L("Fermer", "Close"));
  head.append(close);
  m.append(head, ...items);
  stage.append(m);
  const w = m.offsetWidth,
    h = m.offsetHeight;
  m.style.left = `${Math.max(6, Math.min(stage.clientWidth - w - 6, x + 12))}px`;
  m.style.top = `${Math.max(6, Math.min(stage.clientHeight - h - 6, y - h / 2))}px`;
  menuEl = m;
  syncActs();
  m.querySelector<HTMLElement>("button:not(.ctx-close)")?.focus({ preventScroll: true });
}
$("instruments").addEventListener("pointerdown", closeMenu);
/** orders sent one after the other, stopped at the first refused — one button (its enabling: the first's family) */
function chainButton(text: string, steps: () => [Act, Args][], id?: string) {
  const b = button(
    text,
    async () => {
      const list = steps();
      b.setAttribute("aria-busy", "true");
      let r = { ok: true, msg: "" };
      for (const [act, args] of list) {
        r = await actions.send(act, args);
        if (!r.ok) break;
      }
      b.removeAttribute("aria-busy");
      b.classList.remove("ok", "ko");
      void b.offsetWidth;
      b.classList.add(r.ok ? "ok" : "ko");
      notice(r.ok ? `${text} ✓` : `${text} — ${r.msg || L("refusé", "refused")}`);
      if (r.ok) closeMenu();
      refresh();
    },
    id,
  );
  b.dataset.act = "nav.add";
  return b;
}
/** a number entered in the units shown, sent in SI: [its field, the SI value read back (NaN: none)] */
function numberField(
  label: string,
  valueSI: number | undefined,
  toShown: (x: number) => number,
  unit: string,
): [HTMLElement, () => number] {
  const box = el("label", "", "ctx-field");
  const input = document.createElement("input");
  input.type = "number";
  input.inputMode = "decimal";
  input.value = valueSI === undefined ? "" : String(Math.round(toShown(valueSI)));
  input.setAttribute("aria-label", label);
  box.append(el("span", label), input, el("em", unit));
  return [box, () => (input.value.trim() === "" ? Number.NaN : input.valueAsNumber / toShown(1))];
}
const where = (at: { lat: number; lon: number }) =>
  `${Math.abs(at.lat).toFixed(3)}° ${at.lat >= 0 ? "N" : "S"} · ${Math.abs(at.lon).toFixed(3)}° ${at.lon >= 0 ? "E" : L("O", "W")}`;
const fromCraft = (at: { lat: number; lon: number }) => {
  const g = model.own()?.geo;
  if (!g) return "";
  const q = wgs84Inverse(g.lat, g.lon, at.lat, at.lon);
  const u = unitsOf(views.units);
  return `${L("à", "at")} ${u.fDist(q.d)} · ${L("relèvement", "bearing")} ${String(Math.round(((q.az * 180) / Math.PI + 360) % 360)).padStart(3, "0")}°`;
};

views.onWp = (i, x, y) => {
  const snap = snapNow();
  const wp = snap?.route[i];
  if (!wp) return;
  const u = unitsOf(views.units);
  const [altBox, altVal] = numberField("Altitude", wp.alt, u.alt, u.altName.toLowerCase());
  const [spdBox, spdVal] = numberField(L("Vitesse", "Speed"), wp.spd, u.spd, u.spdName.toLowerCase());
  const row = (box: HTMLElement, set: HTMLElement, clear: HTMLElement) => {
    const r = el("div", "", "ctx-row");
    r.append(box, set, clear);
    return r;
  };
  menu(x, y, `${i + 1}. ${wp.name}`, `${where(wp)} · ${fromCraft(wp)}`, [
    actButton("Direct", "nav.direct", { index: i }, "ctx-wp-direct", (ok) => ok && closeMenu()),
    row(
      altBox,
      actButton(
        L("Fixer", "Set"),
        "nav.point",
        () => (Number.isFinite(altVal()) ? { index: i, alt: Math.round(altVal()) } : { index: i }),
        "ctx-alt-set",
      ),
      actButton(L("Libre", "Free"), "nav.point", { index: i, clearAlt: true }),
    ),
    row(
      spdBox,
      actButton(L("Fixer", "Set"), "nav.point", () => (Number.isFinite(spdVal()) ? { index: i, spd: Math.round(spdVal()) } : { index: i })),
      actButton(L("Libre", "Free"), "nav.point", { index: i, clearSpd: true }),
    ),
    // (CK2: the holding pattern over this waypoint, inbound on the leg that comes to it — from the point before, else from the craft)
    actButton(
      L("Attente sur ce point", "Hold over this waypoint"),
      "ap.mode",
      () => {
        const from = i > 0 ? snap?.route[i - 1] : model.own()?.geo;
        const az = from ? (wgs84Inverse(from.lat, from.lon, wp.lat, wp.lon).az * 180) / Math.PI : mcpNow().hdg;
        return { mode: "hold", lat: wp.lat, lon: wp.lon, inboundDeg: Math.round((az + 360) % 360) % 360 };
      },
      "ctx-wp-hold",
      (ok) => ok && closeMenu(),
    ),
    actButton(L("Supprimer le point", "Remove the waypoint"), "nav.remove", { index: i }, "ctx-wp-remove", (ok) => ok && closeMenu()),
    el(
      "p",
      views.view === "plan"
        ? L("Sur la carte ou le ND : glisser un point le déplace.", "On the map or the ND: drag a waypoint to move it.")
        : L("Glisser le point pour le déplacer.", "Drag the waypoint to move it."),
      "ctx-hint",
    ),
  ]);
};
views.onMoveWp = (i, at) =>
  void fire(null, "nav.move", { index: i, lat: Math.round(at.lat * 1e5) / 1e5, lon: Math.round(at.lon * 1e5) / 1e5 });
// a body, Lagrange point, or a probe (JWST, SOHO) touched on the system map (K6): taken for the target, a mission previewed to it
views.onBody = (id, x, y) => {
  const name = bodyName(id);
  const isLag = id.startsWith("lag:");
  const isProbe = id === "jwst" || id === "soho";
  const defaultArrival = isProbe ? "station" : isLag ? "halo" : "orbit";
  menu(x, y, name, L("Carte système", "System map"), [
    actButton(L("Prendre pour cible", "Take as target"), "sp.target", { name: id }, "ctx-body-target", (ok) => ok && closeMenu()),
    actButton(
      isLag
        ? L(`Orbite Halo vers ${name} — aperçu`, `Halo mission to ${name} — preview`)
        : L(`Mission vers ${name} — aperçu`, `Mission to ${name} — preview`),
      "sp.mission",
      { target: id, arrival: defaultArrival, execute: false },
      "ctx-body-mission",
    ),
    ...(isLag
      ? [
          actButton(
            L(`Orbite Halo vers ${name} — lancer`, `Halo mission to ${name} — fly`),
            "sp.mission",
            { target: id, arrival: "halo", execute: true },
            "ctx-body-halo-go",
            (ok) => ok && closeMenu(),
          ),
        ]
      : []),
  ]);
};
// a burn dragged along the orbit (K6): its new time
views.onNodeMove = (i, dtS) => void fire(null, "sp.node", { action: "shift", index: i, dtS });
views.onObcAction = (action, script) => {
  if (net.room) void fire(null, "cfg.obc", script ? { action, script } : { action });
};
// ---- the air fleet on the map (PLAN-CREW-COCKPIT CK4 — Sam: « flotte sur carte, ordres au doigt, plans de chaque membre »): the pilot's
// crew-fleet asked every 2 s while a map-like view is open, its members' orders and targets drawn (draw/fleet.ts); a member touched — its
// track wng:k — its orders (formation, hold, orbit, land, home, the pilot's target given, taken over), a place touched — a member sent
// there, a target touched — given to a member. The tool « fleet »'s actions, the wheel's and the Command view's.
let fleetAsked = 0;
const fleetNow = () => (views.fleet ?? []).filter((m) => !m.you && m.alive);
net.on("event", ({ from, ev }) => {
  if (ev.kind !== "crew-fleet" || (ev as { to?: unknown }).to !== net.room?.slot || from !== model.selected) return;
  const list = (ev as { list?: unknown }).list;
  if (Array.isArray(list)) {
    views.fleet = list as MapFleetRow[];
    views.request();
  }
});
setInterval(() => {
  if (!net.room || model.selected === null || profile !== "jet" || !["map", "air", "nd", "v3d"].includes(views.view)) return;
  if (Date.now() - fleetAsked < 2000) return;
  fleetAsked = Date.now();
  net.event({ kind: "crew-tools-ask", to: model.selected, what: "fleet" });
}, 500);
/** a fleet order sent (the tool « fleet »), the menu closed when done */
const fleetButton = (text: string, args: Record<string, unknown>, id?: string) =>
  actButton(text, "tool.run", { name: "fleet", args: JSON.stringify(args) }, id, (ok) => {
    if (ok) {
      closeMenu();
      fleetAsked = 0;
    }
  });
/** whether the pilot's craft takes this order at all (its families told): one it never takes is not offered in a menu */
const takes = (act: Act) => {
  const fam = snapNow()?.caps?.fam;
  return !fam || fam.includes(ACTS[act].fam);
};
views.onGround = (at, x, y) => {
  const snap = snapNow();
  // (the Ground view of a spacecraft: the landing point designated where the finger touched — the LPD)
  if (views.view === "ground") {
    const q = { lat: Math.round(at.lat * 1e5) / 1e5, lon: Math.round(at.lon * 1e5) / 1e5 };
    views.marker = [x, y];
    views.request();
    menu(x, y, L("Point choisi", "Point chosen"), `${q.lat.toFixed(4)}° ${q.lon.toFixed(4)}°`, [
      actButton(
        L("Désigner pour l’atterrissage (LPD)", "Designate for the landing (LPD)"),
        "sp.lpd",
        q,
        "ctx-lpd",
        (ok) => ok && closeMenu(),
      ),
    ]);
    return;
  }
  const own = model.own();
  const route = snap?.route ?? [];
  const active = snap?.nav?.active ?? route.length;
  const p = { lat: Math.round(at.lat * 1e5) / 1e5, lon: Math.round(at.lon * 1e5) / 1e5 };
  views.marker = [x, y];
  views.request();
  // (a helicopter: it goes there by itself, lands there, goes round it — its autopilot's own flight)
  const heli = profile === "heli";
  const plans = takes("nav.add");
  menu(x, y, L("Point choisi", "Point chosen"), `${where(p)} · ${fromCraft(p)}`, [
    ...(heli
      ? [
          actButton(L("Y aller", "Go there"), "heli.go", p, "ctx-heli-go", (ok) => ok && closeMenu()),
          actButton(L("S’y poser", "Land there"), "heli.go", { ...p, land: true }, "ctx-heli-land", (ok) => ok && closeMenu()),
          actButton(
            L("Tourner autour, 400 m", "Go round it, 400 m"),
            "heli.tour",
            { ...p, r: 400 },
            "ctx-heli-tour",
            (ok) => ok && closeMenu(),
          ),
        ]
      : []),
    // (a drone, a pilot on foot: no flight plan — the place and its distance alone)
    ...(heli || !plans
      ? []
      : [
          chainButton(
            L("Direct ici", "Direct here"),
            () =>
              route.length >= 2
                ? [
                    ["nav.add", { ...p, index: active }],
                    ["nav.direct", { index: active }],
                  ]
                : [
                    ...(route.length === 0 && own?.geo ? ([["nav.add", { lat: own.geo.lat, lon: own.geo.lon }]] as [Act, Args][]) : []),
                    ["nav.add", p],
                    ["nav.direct", { index: Math.max(1, route.length) }],
                  ],
            "ctx-direct-here",
          ),
        ]),
    ...(plans
      ? [actButton(L("Ajouter à la fin du plan", "Add at the plan's end"), "nav.add", p, "ctx-append", (ok) => ok && closeMenu())]
      : []),
    // (CK4: a fleet member sent there — its goto, then an orbit over it)
    ...fleetNow().map((m) =>
      fleetButton(
        L(`Envoyer ${m.name} ici`, `Send ${m.name} here`),
        { action: "order", k: m.k, order: "goto", ...p },
        `ctx-fleet-goto-${m.k}`,
      ),
    ),
    ...(route[active]
      ? [
          actButton(
            L(`Insérer avant ${route[active]!.name}`, `Insert before ${route[active]!.name}`),
            "nav.add",
            { ...p, index: active },
            undefined,
            (ok) => ok && closeMenu(),
          ),
        ]
      : []),
  ]);
};
// (an airfield, an approach or its threshold touched on the radar or the ND: the approach chosen there — PLAN-APPROCHES AP6, the
// same action as the APP box's)
views.onApproach = (what) => {
  void fire(null, "app.select", {
    field: what.field.slice(0, 12),
    ...(what.approach ? { approach: what.approach.slice(0, 12) } : {}),
    ...(what.rwy ? { rwy: what.rwy.slice(0, 8) } : {}),
  });
};
views.onContact = (id, x = stage.clientWidth / 2, y = stage.clientHeight / 2) => {
  views.selectedContact = id;
  const u = unitsOf(views.units);
  const own = model.own();
  const c = own?.snapshot?.radar?.contacts.find((c) => c.id === id);
  const t = model.contacts().find((t) => t.id === id);
  // (a track of the spacecraft's sensors — PLAN-RADAR-AAA RD4 —: its range, its rate, who holds it; targeted only)
  const sp = c || t ? undefined : own?.snapshot?.spacePic?.tracks.find((q) => q.id === id);
  const name = c?.name ?? t?.name ?? sp?.name ?? id;
  const info = sp
    ? `${u.fDist(sp.range)} · ${sp.rate <= 0 ? "▼" : "▲"}${Math.abs(sp.rate).toFixed(1)} m/s · ${sp.hidden ? L("caché", "hidden") : sensorWords(sp.sensors)}`
    : c
      ? `${u.fDist(Math.hypot(c.e, c.n))} · Δh ${u.fAlt(c.dz)} · ${c.iff}`
      : t
        ? [
            t.type,
            SIDES[t.side] ? L(...SIDES[t.side]!) : t.side,
            t.alt !== null ? u.fAlt(t.alt) : "",
            t.spd !== null ? u.fSpd(t.spd) : "",
            fromCraft(t),
          ]
            .filter(Boolean)
            .join(" · ")
        : "";
  const air = !!c || t?.kind === "air";
  // (CK4: a fleet member — its track wng:k —: its orders; another track: given to a member as its target)
  const wk = /^wng:(\d+)$/.exec(id);
  const member = wk ? fleetNow().find((m) => m.k === Number(wk[1])) : undefined;
  const sel = own?.snapshot?.radar?.selected ?? null;
  const fleetItems: HTMLElement[] = member
    ? [
        el("p", `${L("Flotte", "Fleet")} · ${member.name} · ${member.order.toUpperCase()}`, "ctx-hint"),
        fleetButton(L("En formation", "Join the formation"), { action: "order", k: member.k, order: "form" }, "ctx-fleet-form"),
        fleetButton(L("Attente ici", "Hold here"), { action: "order", k: member.k, order: "hold" }, "ctx-fleet-hold"),
        fleetButton(
          L("Orbite ici", "Orbit here"),
          { action: "order", k: member.k, order: "orbit", lat: member.lat, lon: member.lon, radius: 5000 },
          "ctx-fleet-orbit",
        ),
        fleetButton(
          L("Atterrir au plus près", "Land at the nearest field"),
          { action: "order", k: member.k, order: "land" },
          "ctx-fleet-land",
        ),
        fleetButton(L("Suivre mon plan", "Fly my plan"), { action: "order", k: member.k, order: "myplan" }, "ctx-fleet-myplan"),
        ...(sel && sel !== id && member.type === "f35"
          ? [
              fleetButton(
                L("Lui donner la cible du pilote", "Give it the pilot's target"),
                { action: "assign", member: id, track: sel },
                "ctx-fleet-assign-sel",
              ),
            ]
          : []),
        ...(member.tgt
          ? [fleetButton(L("Lui retirer sa cible", "Take its target away"), { action: "assign_clear", member: id }, "ctx-fleet-clear")]
          : []),
        fleetButton(L("Prendre en main", "Take over"), { action: "possess", k: member.k }, "ctx-fleet-possess"),
      ]
    : (t?.side === "hostile" || c?.iff === "hostile") && !id.startsWith("wng:")
      ? fleetNow()
          .filter((m) => m.type === "f35")
          .map((m) =>
            fleetButton(
              L(`Donner à ${m.name}`, `Give to ${m.name}`),
              { action: "assign", member: `wng:${m.k}`, track: id.startsWith("f:") ? `cmb:${id.slice(2)}` : id },
              `ctx-fleet-give-${m.k}`,
            ),
          )
      : [];
  menu(x, y, name, info, [
    ...fleetItems,
    // (designated to the pilot: selected on all his screens — PLAN-RADAR-AAA RD9)
    ...(profile === "heli" && !air && t && Number.isFinite(t.lat) && Number.isFinite(t.lon)
      ? [actButton(L("Y aller", "Go there"), "heli.go", { lat: t.lat, lon: t.lon }, "ctx-heli-go", (ok) => ok && closeMenu())]
      : []),
    ...(sp || !takes("wp.designate")
      ? []
      : [actButton(L("Désigner au pilote", "Designate to the pilot"), "wp.designate", { id }, "ctx-designate", (ok) => ok && closeMenu())]),
    ...(takes("nav.target") ? [actButton(L("Cibler", "Target"), "nav.target", { name, id }, "ctx-target", (ok) => ok && closeMenu())] : []),
    ...(air && takes("ap.traffic")
      ? [
          actButton(
            L("Intercepter", "Intercept"),
            "ap.traffic",
            { action: "intercept", name, id },
            "ctx-intercept",
            (ok) => ok && closeMenu(),
          ),
          actButton(
            L("Rejoindre en formation", "Join in formation"),
            "ap.traffic",
            { action: "join", name, id },
            "ctx-join",
            (ok) => ok && closeMenu(),
          ),
          ...(takes("wp.lock")
            ? [actButton(L("Verrouiller", "Lock"), "wp.lock", { target: name, id }, "ctx-lock", (ok) => ok && closeMenu())]
            : []),
        ]
      : []),
  ]);
  views.request();
};

document.addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    radio.gate.cancel();
    showCrew(false);
    closeMenu();
  }
});
addEventListener("pagehide", () => {
  radio.stop();
  net.close();
});
setInterval(() => {
  if (!document.hidden) refresh();
}, 250);
// (another craft in the pilot's figures: its console at once, not at the next beat — a tab touched meanwhile was the craft left's, its view
// lost when the strip changed; seen by the e2e, 28 Dec 2026)
const syncCraft = () => void (craftKey !== "#" && keyOf(snapNow()?.craft) !== craftKey && refresh());
net.on("event", ({ ev }) => void (ev.kind === "instruments" && syncCraft()));
// ---- the console's language (docs/CREW.md): chosen in its header or its lobby, the browser's by default; every text
// redrawn at once — the page's own, the views' names, the tiles, the panels, the MCP, the journal
const langButton = $("lang-button"),
  langPick = $<HTMLSelectElement>("lang-pick");
function relabel() {
  applyStatic();
  langButton.textContent = lang() === "fr" ? "EN" : "FR";
  langButton.title = L("Passer la console en anglais", "Switch the console to French");
  langPick.value = lang();
  stationsList();
  // (built once with their words: built again)
  const p = profile;
  profile = null;
  setProfile(p ?? "jet");
  $("metrics").replaceChildren();
  mcp.replaceChildren();
  delete mcp.dataset.sig;
  delete $("board").dataset.key;
  delete $("traffic-summary").dataset.key;
  const list = document.getElementById("contact-list");
  if (list) delete list.dataset.signature;
  rosterKey = pilotKey = alertKey = sysKey = fleetKey = "";
  closeMenu();
  setUnits(views.units);
  controls();
  syncRadio();
  views.request();
}
onLang(relabel);
langButton.addEventListener("click", () => setLang(lang() === "fr" ? "en" : "fr"));
langPick.addEventListener("change", () => setLang(langPick.value === "en" ? "en" : "fr"));
applyStatic();
langButton.textContent = lang() === "fr" ? "EN" : "FR";
langPick.value = lang();
// (the world's runways — PLAN-RADAR-AAA RD11 —: from the simulator's site, one level up; a tile in, the views redrawn)
setRunwaysBase(new URL("../runways/v1/", location.href).href);
// (the approaches' tiles beside the runways' — PLAN-APPROCHES AP6)
setApproachesBase(new URL("../approaches/v1/", location.href).href);
runwaysEvents.onLoad = () => views.request();
Object.assign(window, {
  __crew: {
    net,
    model,
    views,
    radio,
    actions,
    commands,
    deck,
    join,
    setView: (v: CrewView) => (syncCraft(), setView(v)),
    /** the map's ground as last drawn (draw/geo.ts) */
    map: mapState,
    lang,
    setLang,
    // (CK1 — the post, the flight's phase seen, whether the view follows it)
    post: () => ({ station: station.id, call: station.call, phase: lastPhase, auto: autoView }),
  },
});
setUnits(views.units);
setProfile("jet");
setView("air");
refresh();
showLobby();
// (reloaded by its own button for a newer console: back in the room it was in)
try {
  const back = sessionStorage.getItem("kerr.crew.again");
  sessionStorage.removeItem("kerr.crew.again");
  if (back && normCode(initialParams.get("join") ?? "") === back) void join(back, name.value);
} catch {}
// (in a room and idle: the other crafts' parts fetched, for a craft changed later, a link lost, a site updated meanwhile)
net.on("room", () => {
  if (net.room) (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 3000)))(() => void parts.all());
});
