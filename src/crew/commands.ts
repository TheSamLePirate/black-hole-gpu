// The game's commands from the crew's console (docs/PLAN-GUERRE-AAA.md W10 — Sam, 2 Dec 2026: « Crew doit être capable de tout faire, sauf
// le manche »). The pilot followed tells the console the game's tools a crew may run (`crew-tools`, asked by `crew-tools-ask`: their
// names, what they do, their arguments' schemas — src/net/crewcmd.ts CREW_TOOLS); the console builds each one's form from its schema —
// its action first, then its other arguments: a number its range, a choice its list, a flag yes or no, a list or an object as JSON — and
// sends it as the act « tool.run » (the very function TARS runs, its arguments checked there against the same schema). Its answer comes
// back in the board's journal and under the form.
import type { Param } from "../ai/tool-schema";
import type { NetClient } from "../net/client";
import type { CrewTool } from "../net/crewcmd";
import type { CrewActions } from "./actions";
import { L } from "./lang";
import type { CrewModel } from "./model";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

/** a field of a tool's argument: its control and how its value is read (undefined: left out) */
interface Field {
  name: string;
  row: HTMLElement;
  read(): unknown;
}

function field(name: string, p: Param, required: boolean): Field {
  const row = el("label", "", "cmd-field");
  row.append(el("span", `${name}${required ? " *" : ""}`));
  if (p.type === "string" && p.enum) {
    const s = el("select");
    s.append(el("option", "—"), ...p.enum.map((v) => Object.assign(el("option", v), { value: v })));
    (s.firstChild as HTMLOptionElement).value = "";
    row.append(s);
    return { name, row, read: () => s.value || undefined };
  }
  if (p.type === "boolean") {
    const s = el("select");
    for (const [v, t] of [
      ["", "—"],
      ["true", L("oui", "yes")],
      ["false", L("non", "no")],
    ])
      s.append(Object.assign(el("option", t), { value: v }));
    row.append(s);
    return { name, row, read: () => (s.value === "" ? undefined : s.value === "true") };
  }
  if (p.type === "number") {
    const i = el("input");
    i.type = "number";
    i.step = p.integer ? "1" : "any";
    if (p.minimum !== undefined) i.min = String(p.minimum);
    if (p.maximum !== undefined) i.max = String(p.maximum);
    i.placeholder = p.minimum !== undefined || p.maximum !== undefined ? `${p.minimum ?? ""}…${p.maximum ?? ""}` : "";
    row.append(i);
    return { name, row, read: () => (i.value.trim() === "" ? undefined : Number(i.value)) };
  }
  if (p.type === "string") {
    const i = el("input");
    i.maxLength = p.maxLength ?? 200;
    row.append(i);
    return { name, row, read: () => i.value.trim() || undefined };
  }
  // (a list, an object: as JSON)
  const t = el("textarea");
  t.rows = 2;
  t.placeholder = p.type === "array" ? "[ … ]" : "{ … }";
  row.append(t);
  return {
    name,
    row,
    read: () => {
      if (!t.value.trim()) return undefined;
      return JSON.parse(t.value);
    },
  };
}

export class CrewCommands {
  readonly box = el("section", "", "board cmd-box");
  /** the catalogue of the pilot followed (null: not yet told), whose it is */
  tools: CrewTool[] | null = null;
  private of: number | null = null;
  private askedAt = 0;
  private toolSel = el("select");
  private about = el("p", "", "muted small");
  private form = el("div", "", "cmd-form");
  private out = el("p", "", "cmd-out small");
  private fields: Field[] = [];

  constructor(
    private net: NetClient,
    private model: CrewModel,
    private actions: CrewActions,
  ) {
    this.box.setAttribute("aria-label", L("Commandes du jeu", "Game commands"));
    this.box.dataset.test = "crew-commands";
    const send = el("button", L("Envoyer", "Send"), "cmd-send");
    send.type = "button";
    send.onclick = () => void this.send();
    this.toolSel.setAttribute("aria-label", L("Commande", "Command"));
    this.toolSel.onchange = () => this.build();
    this.box.append(
      el("h3", L("Commandes du jeu", "Game commands")),
      el("p", L("Tout ce que le pilote peut faire, sauf piloter.", "Anything the pilot can do, but fly."), "muted small"),
      this.toolSel,
      this.about,
      this.form,
      send,
      this.out,
    );
    net.on("event", ({ from, ev }) => {
      if (ev.kind !== "crew-tools" || ev.to !== this.net.room?.slot || from !== this.model.selected) return;
      if (!Array.isArray(ev.list)) return;
      this.tools = (ev.list as CrewTool[]).filter((t) => t && typeof t.name === "string" && t.params && typeof t.params === "object");
      this.of = from;
      this.fill();
    });
  }

  /** each refresh: the catalogue asked of the pilot followed (again every 5 s until told; anew when another is followed) */
  sync() {
    const to = this.model.selected;
    if (to !== this.of) {
      this.tools = null;
      this.of = to;
      this.fill();
    }
    if (to === null || this.tools || !this.net.room) return;
    const now = Date.now();
    if (now - this.askedAt < 5000) return;
    this.askedAt = now;
    this.net.event({ kind: "crew-tools-ask", to });
  }

  private fill() {
    const keep = this.toolSel.value;
    this.toolSel.replaceChildren(...(this.tools ?? []).map((t) => Object.assign(el("option", t.name), { value: t.name })));
    if (!this.tools?.length) {
      this.toolSel.append(Object.assign(el("option", L("(en attente du pilote)", "(waiting for the pilot)")), { value: "" }));
      this.form.replaceChildren();
      this.about.textContent = "";
      return;
    }
    if (keep && this.tools.some((t) => t.name === keep)) this.toolSel.value = keep;
    this.build();
  }

  /** the form of the tool chosen: its action first, then its other arguments */
  private build() {
    const T = this.tools?.find((t) => t.name === this.toolSel.value);
    this.about.textContent = T?.about ?? "";
    this.fields = [];
    this.form.replaceChildren();
    if (!T) return;
    const names = Object.keys(T.params).sort((a, b) => (a === "action" ? -1 : b === "action" ? 1 : 0));
    for (const n of names) {
      const f = field(n, T.params[n]!, T.required.includes(n));
      this.fields.push(f);
      this.form.append(f.row);
    }
  }

  /** the command chosen sent: its arguments those filled in; its answer said under it */
  async send(): Promise<boolean> {
    const name = this.toolSel.value;
    if (!name) return false;
    const args: Record<string, unknown> = {};
    try {
      for (const f of this.fields) {
        const v = f.read();
        if (v !== undefined) args[f.name] = v;
      }
    } catch {
      this.out.textContent = L("JSON illisible", "Unreadable JSON");
      this.out.dataset.state = "ko";
      return false;
    }
    return this.run(name, args);
  }

  /** (tests, the console's other buttons) a tool run on the pilot followed with these arguments: its answer said here */
  async run(name: string, args: Record<string, unknown>): Promise<boolean> {
    this.out.textContent = "…";
    const r = await this.actions.send("tool.run", { name, args: JSON.stringify(args) });
    this.out.textContent = r.msg || (r.ok ? L("Fait", "Done") : L("Refusé", "Refused"));
    this.out.dataset.state = r.ok ? "ok" : "ko";
    return r.ok;
  }
}
