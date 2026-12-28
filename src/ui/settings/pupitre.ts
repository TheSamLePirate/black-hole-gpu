// The Circuit Playground panel's screen, in Paramètres › Commandes (docs/PLAN-PUPITRE-CPX.md, docs/PUPITRE-CPX.md): the board drawn as it
// lies on the desk, its lights those of the real one, its buttons and its pads clicked or touched — a player without the board has the same
// thing —; the real one connected by his click, tried, let go; each craft's pages looked at. The drawn board is the board's own code
// (src/pupitre/board.ts), on a cable of its own.
import firmwareUrl from "../../../devices/circuit-playground/pupitre-cpx.uf2" with { type: "file" };
import { t, type Text, tr } from "../../i18n";
import { LED_X, LED_Y } from "../../pupitre/board";
import { CRAFT_PAGES } from "../../pupitre/crafts";
import type { DemoCraft } from "../../pupitre/demo";
import type { PanelPhase, PupitreHost, VirtualBoard } from "../../pupitre/host";
import { CONTACTS, type Contact } from "../../pupitre/link";
import { BOARD_VERSION, LEDS } from "../../pupitre/protocol";
import type { VesselId } from "../../vessels";
import { el, h } from "../kit";
import type { MenuScreen } from "../menu/router";

export const T = {
  title: { fr: "Circuit Playground", en: "Circuit Playground" },
  hint: {
    fr: "La petite carte ronde d'Adafruit en poste de pilotage : ses dix voyants montrent le vol, ses boutons commandent",
    en: "Adafruit's little round board as a cockpit panel: its ten lights show the flight, its buttons command",
  },
  connect: { fr: "Connecter la carte…", en: "Connect the board…" },
  connectHint: {
    fr: "Le navigateur montre une petite fenêtre : choisir « Circuit Playground Express », puis « Connexion ». Une carte déjà connue se reconnecte seule si l'option est allumée.",
    en: "The browser shows a small window: choose “Circuit Playground Express”, then “Connect”. A known board connects by itself when the option is on.",
  },
  disconnect: { fr: "Déconnecter la carte", en: "Disconnect the board" },
  test: { fr: "Essayer les voyants", en: "Try the lights" },
  testHint: { fr: "Un par un en blanc, puis rouge, vert et bleu", en: "One by one in white, then red, green and blue" },
  program: { fr: "Le programme de la carte (.uf2)", en: "The board's program (.uf2)" },
  programHint: {
    fr: "Presser deux fois vite le petit bouton RESET au centre : les voyants deviennent verts et un disque CPLAYBOOT apparaît. Y copier ce fichier ; la carte redémarre seule. Il remplace le programme qu'elle avait.",
    en: "Press the small RESET button in the middle twice, quickly: the lights turn green and a CPLAYBOOT disk appears. Copy this file onto it; the board restarts by itself. It replaces the program the board had.",
  },
  show: { fr: "Montrer", en: "Show" },
  live: { fr: "Le jeu, maintenant", en: "The game, now" },
  photoDrone: { fr: "Drone photo", en: "Photo drone" },
  racer: { fr: "Drone de course", en: "Racing drone" },
  watch: { fr: "je regarde", en: "I watch" },
  pilot: { fr: "je pilote", en: "I fly" },
  next: { fr: "Page suivante (long : le choix du jeu)", en: "Next page (long: the game's choice)" },
  less: { fr: "Moins de lumière", en: "Less light" },
  more: { fr: "Plus de lumière", en: "More light" },
  tilt: { fr: "Réservé au manche par inclinaison", en: "Kept for flying by tilting" },
  long: { fr: "long : rendre les commandes", en: "long: take the controls back" },
} satisfies Record<string, Text>;

const PHASES: Record<PanelPhase, Text> = {
  off: { fr: "Aucune carte connectée", en: "No board connected" },
  opening: { fr: "Ouverture du port…", en: "Opening the port…" },
  greeting: { fr: "La carte est attendue…", en: "Waiting for the board…" },
  live: { fr: "Carte connectée", en: "Board connected" },
  silent: { fr: "La carte ne répond plus : ses commandes sont lâchées", en: "The board no longer answers: its commands are let go" },
  foreign: {
    fr: "Cette carte n'a pas le programme du jeu : installer le fichier .uf2 ci-dessous",
    en: "This board does not run the game's program: install the .uf2 file below",
  },
};
const NO_SERIAL: Text = {
  fr: "Ce navigateur n'a pas de port série : Chrome ou Edge sur un ordinateur. La carte dessinée ici marche partout.",
  en: "This browser has no serial ports: Chrome or Edge on a computer. The board drawn here works everywhere.",
};
const NAMES: Record<VesselId, string> = {
  ...{ f35: "F-35B/C", a320: "A320", h145: "H145", ec130: "EC130", ranger: "Ranger", lander: "Lander", endurance: "Endurance" },
  ...{ shuttle: "Space Shuttle", drone: "Drone" },
};

const NS = "http://www.w3.org/2000/svg";
function svg(tag: string, attrs: Record<string, string | number>, ...kids: (SVGElement | string)[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}
/** the pads round the board, the socket up: up the right side A1 to A3, down the left A4 to A7 (Adafruit's pinout: from A0, at the bottom
 *  right, counter-clockwise) */
const PAD_ANGLE: Record<string, number> = { A1: 122, A2: 95, A3: 60, A4: 300, A5: 278, A6: 255, A7: 230 };

/** The board as an image, its lights drawn from a ring of colours; `finger`: a contact put down, lifted; `flip`: the switch. */
export function drawBoard(finger?: (c: Contact, down: boolean) => void, flip?: () => void) {
  const lights: SVGElement[] = [];
  const at = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r] as const;
  const root = svg("svg", { viewBox: "-110 -118 220 228", class: "cpx", role: "group", "aria-label": "Circuit Playground Express" });
  root.append(
    svg("rect", { x: -13, y: -114, width: 26, height: 20, rx: 3, class: "cpx-usb" }),
    svg("circle", { r: 100, class: "cpx-pcb" }),
    svg("circle", { r: 34, class: "cpx-core" }),
  );
  const contact = (c: Contact, x: number, y: number, shape: SVGElement, dy = 0) => {
    const g = svg("g", {
      class: "cpx-touch",
      tabindex: finger ? 0 : -1,
      role: "button",
      "aria-label": c,
      "data-contact": c,
      transform: `translate(${x} ${y})`,
    });
    const label = svg("text", { y: dy + 3, class: "cpx-label" }, c);
    g.append(shape, label);
    if (finger) {
      const down = (e: Event) => {
        e.preventDefault();
        finger(c, true);
        g.classList.add("is-down");
      };
      const up = () => {
        finger(c, false);
        g.classList.remove("is-down");
      };
      g.addEventListener("pointerdown", (e) => {
        g.setPointerCapture?.((e as PointerEvent).pointerId);
        down(e);
      });
      for (const t of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) g.addEventListener(t, up);
      g.addEventListener("keydown", (e) => {
        const k = e as KeyboardEvent;
        if (k.key !== "Enter" && k.key !== " ") return;
        k.stopPropagation();
        if (!k.repeat) down(k);
      });
      g.addEventListener("keyup", up);
    }
    root.append(g);
  };
  contact("A", -52, 0, svg("circle", { r: 11, class: "cpx-button" }));
  contact("B", 52, 0, svg("circle", { r: 11, class: "cpx-button" }));
  for (const [c, a] of Object.entries(PAD_ANGLE)) {
    const [x, y] = at(a, 90);
    contact(c as Contact, x, y, svg("circle", { r: 9.5, class: "cpx-pad" }));
  }
  for (let i = 0; i < LEDS; i++) {
    const l = svg("circle", { cx: (LED_X[i]! / 127) * 70, cy: (-LED_Y[i]! / 127) * 70, r: 6.5, class: "cpx-led", "data-led": i });
    lights.push(l);
    root.append(l);
  }
  const knob = svg("rect", { x: -9, y: 46, width: 9, height: 8, rx: 1.5, class: "cpx-knob" });
  const sw = svg("g", { class: "cpx-switch", tabindex: flip ? 0 : -1, role: "switch", "aria-label": tr(T.pilot) });
  sw.append(svg("rect", { x: -10, y: 45, width: 20, height: 10, rx: 2, class: "cpx-slot" }), knob);
  if (flip) {
    sw.addEventListener("click", flip);
    sw.addEventListener("keydown", (e) => {
      const k = e as KeyboardEvent;
      if (k.key !== "Enter" && k.key !== " ") return;
      e.stopPropagation();
      e.preventDefault();
      flip();
    });
  }
  root.append(sw);
  const seen = new Array<string>(LEDS).fill("");
  return {
    root,
    light(ring: Uint8Array) {
      for (let i = 0; i < LEDS; i++) {
        const c = `rgb(${ring[i * 3]} ${ring[i * 3 + 1]} ${ring[i * 3 + 2]})`;
        if (c === seen[i]) continue;
        seen[i] = c;
        lights[i]!.style.setProperty("--led", c);
      }
    },
    left(is: boolean) {
      knob.setAttribute("x", is ? "-9" : "0");
      sw.setAttribute("aria-checked", String(!is));
    },
  };
}

const bitOf = (c: Contact) => CONTACTS.indexOf(c);

export function pupitreScreen(P: PupitreHost, host: { toast(text: string): void; prompts(): HTMLElement }): MenuScreen {
  let V: VirtualBoard | null = null;
  let raf = 0;
  let refresh = () => {};
  return {
    id: "settings:pupitre",
    build: () => {
      const page = h("div", { class: "tt-page pls-page", "data-testid": "pupitre" });
      const list = h("nav", { class: "pls-list", "aria-label": tr(T.title) });
      const help = el("p", "pls-help", tr(T.hint));
      const status = h("p", { class: "cpx-status", "data-testid": "pupitre-status", role: "status" });
      const act = (id: string, title: Text, hint: Text | null, go: () => void) => {
        const b = h(
          "button",
          { class: "m-item tt-act", type: "button", "data-testid": `pupitre-${id}`, "data-focus-id": id },
          h("span", { class: "tt-act-row" }, el("span", "", tr(title))),
        );
        b.addEventListener("click", go);
        b.addEventListener("focus", () => (help.textContent = tr(hint ?? T.hint)));
        return b;
      };
      const say = (why: string | null) => why && host.toast(t(why));
      const connect = act("connect", T.connect, T.connectHint, () => void P.connect().then(say));
      const disconnect = act("disconnect", T.disconnect, null, () => void P.disconnect());
      const program = h(
        "a",
        {
          class: "m-item tt-act",
          href: firmwareUrl,
          download: `pupitre-cpx-${BOARD_VERSION}.uf2`,
          "data-testid": "pupitre-program",
          "data-focus-id": "program",
        },
        h("span", { class: "tt-act-row" }, el("span", "", tr(T.program))),
        el("small", "", tr(T.programHint)),
      );
      const crafts: [DemoCraft | null, string][] = [
        [null, tr(T.live)],
        ...(Object.keys(CRAFT_PAGES) as VesselId[]).filter((v) => v !== "drone").map((v): [DemoCraft, string] => [v, NAMES[v]]),
        ["drone", tr(T.racer)],
        ["photo-drone", tr(T.photoDrone)],
      ];
      const show = h("select", { class: "pls-select", "data-testid": "pupitre-show", "aria-label": tr(T.show) }) as HTMLSelectElement;
      show.append(...crafts.map(([id, name]) => h("option", { value: id ?? "" }, name)));
      show.addEventListener("change", () => P.show((show.value || null) as DemoCraft | null));
      list.append(
        connect,
        disconnect,
        act("test", T.test, T.testHint, () => void P.test()),
        h("label", { class: "cpx-show" }, el("span", "", tr(T.show)), show),
        program,
      );
      const drawn = drawBoard(
        (c, down) => {
          const f = V?.fingers;
          if (!f) return;
          const i = bitOf(c);
          if (i < 2) f.buttons = down ? f.buttons | (1 << i) : f.buttons & ~(1 << i);
          else f.touch = down ? f.touch | (1 << (i - 2)) : f.touch & ~(1 << (i - 2));
        },
        () => {
          if (V) V.fingers.left = !V.fingers.left;
        },
      );
      const now = h("p", { class: "cpx-now", "data-testid": "pupitre-page" });
      const legend = h("dl", { class: "cpx-legend", "data-testid": "pupitre-legend" });
      let told = "";
      refresh = () => {
        const S = P.status();
        const line = S.supported ? tr(PHASES[S.phase]) : tr(NO_SERIAL);
        status.textContent = S.error && S.phase === "off" ? `${line} — ${t(S.error)}` : line + (S.board ? ` · ${S.board.version}` : "");
        status.dataset.phase = S.phase;
        connect.hidden = !S.supported || S.phase !== "off";
        disconnect.hidden = S.phase === "off";
        const { page: at, pads, auto } = P.legend();
        const key = JSON.stringify([at?.id, auto, V?.fingers.left, pads?.A1.name.en]);
        if (key === told) return;
        told = key;
        now.textContent = at ? `${tr(at.name)}${auto ? " · auto" : ""} — ${tr(V?.fingers.left ? T.watch : T.pilot)}` : "";
        const rows: [string, string][] = at
          ? [
              ["A", `${tr(at.a.name)} (${tr(T.long)})`],
              ["B", tr(at.b?.name ?? T.next)],
              ...(pads ? (["A1", "A2", "A3", "A4"] as const).map((c): [string, string] => [c, tr(pads[c].name)]) : []),
              ["A5", tr(at.less?.name ?? T.less)],
              ["A6", tr(at.more?.name ?? T.more)],
              ["A7", tr(T.tilt)],
            ]
          : [];
        legend.replaceChildren(...rows.flatMap(([k, v]) => [el("dt", "", k), el("dd", "", v)]));
      };
      const frame = () => {
        if (!V) return;
        drawn.light(V.board.look(performance.now()));
        drawn.left(V.fingers.left);
        refresh();
        raf = requestAnimationFrame(frame);
      };
      V = P.openVirtual();
      frame();
      page.append(
        h("header", { class: "pls-head" }, h("h2", { class: "pz-title" }, tr(T.title))),
        h(
          "div",
          { class: "pls-body" },
          h("div", { class: "pls-side" }, list),
          h("aside", { class: "pls-explain cpx-side" }, status, drawn.root, now, legend, help),
        ),
        host.prompts(),
      );
      return page;
    },
    leave: () => {
      cancelAnimationFrame(raf);
      V = null;
      P.closeVirtual();
    },
  };
}
