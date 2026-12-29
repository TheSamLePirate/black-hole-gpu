// The craft's guides for the players (docs/guides/<id>.html), made from their sources (docs/guides/_src/<id>.html, the chapters they share
// in _src/commun/) and the kit's tags (docs/guides/_src/KIT.md): the annotated plates, the keyboard drawn, the pad, the check-lists.
//
//   bun scripts/build-guides.ts            every page written
//   bun scripts/build-guides.ts ranger     that one
//   bun scripts/build-guides.ts --check    nothing written: a page out of date, a key the game does not bind that way, an image or an
//                                          anchor missing → exit 1 (also tests/guides.test.ts)
//
// The keys are the game's own: each « do » of a source is looked up in src/input/keymap.ts (KEYMAP) and bindings.ts (HELD_DEFAULTS), so a
// guide cannot name a key that does something else — the day the key changes, the check says which guide to correct.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { HELD_DEFAULTS } from "../src/input/bindings";
import { BINDINGS } from "../src/input/keymap";

const ROOT = resolve(import.meta.dir, "..");
export const GUIDES_DIR = join(ROOT, "docs/guides");
const SRC = join(GUIDES_DIR, "_src");

/** The craft, in the order of the index. */
export const GUIDES: { id: string; nom: string; genre: string }[] = [
  { id: "f35", nom: "F-35B et F-35C", genre: "Avion de combat" },
  { id: "a320", nom: "Airbus A320", genre: "Avion de ligne" },
  { id: "h145", nom: "H145", genre: "Hélicoptère de secours" },
  { id: "ec130", nom: "EC130", genre: "Hélicoptère de tourisme" },
  { id: "drone", nom: "Drones", genre: "FPV et prise de vue" },
  { id: "navette", nom: "Navette spatiale", genre: "Orbiteur et lanceur" },
  { id: "ranger", nom: "Ranger", genre: "Vaisseau, planeur et explorateur" },
  { id: "lander", nom: "Lander", genre: "Atterrisseur" },
  { id: "endurance", nom: "Endurance", genre: "Vaisseau-mère" },
];

// ---- the keys ------------------------------------------------------------------------------------------------------------------

/** A physical key as the three keyboards print it: [AZERTY Mac, AZERTY PC, QWERTY]. */
const LAYOUT: Record<string, [string, string, string]> = {
  KeyQ: ["A", "A", "Q"],
  KeyW: ["Z", "Z", "W"],
  KeyA: ["Q", "Q", "A"],
  KeyZ: ["W", "W", "Z"],
  KeyM: [",", ",", "M"],
  Semicolon: ["M", "M", ";"],
  Comma: [";", ";", ","],
  Period: [":", ":", "."],
  Slash: ["=", "!", "/"],
  Quote: ["ù", "ù", "'"],
  Minus: [")", ")", "-"],
  Equal: ["-", "=", "="],
  BracketLeft: ["^", "^", "["],
  BracketRight: ["$", "$", "]"],
  Backslash: ["`", "*", "\\"],
  Backquote: ["<", "²", "`"],
  IntlBackslash: ["@", "<", "§"],
};
const NAMED: Record<string, string> = {
  ShiftLeft: "Maj",
  ShiftRight: "Maj droite",
  AltLeft: "Alt",
  AltRight: "Alt droite",
  ControlLeft: "Ctrl",
  MetaLeft: "Cmd",
  CapsLock: "Verr. Maj",
  Backspace: "Retour arrière",
  Enter: "Entrée",
  Space: "Espace",
  Tab: "Tab",
  Escape: "Échap",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  PageUp: "Page ↑",
  PageDown: "Page ↓",
  End: "Fin",
  Home: "Début",
  Delete: "Suppr",
};
/** The characters typed (« 'm »): where they lie on [AZERTY, QWERTY] — the scene's letters go by what is typed, not by the place. */
const TYPED: Record<string, [string, string]> = {
  a: ["KeyQ", "KeyA"],
  q: ["KeyA", "KeyQ"],
  z: ["KeyW", "KeyZ"],
  w: ["KeyZ", "KeyW"],
  m: ["Semicolon", "KeyM"],
};

const labels = (code: string): [string, string, string] => {
  if (NAMED[code]) return [NAMED[code]!, NAMED[code]!, NAMED[code]!];
  if (LAYOUT[code]) return LAYOUT[code]!;
  if (/^Key[A-Z]$/.test(code)) return [code[3]!, code[3]!, code[3]!];
  if (/^Digit\d$/.test(code)) return [code[5]!, code[5]!, code[5]!];
  if (/^F\d{1,2}$/.test(code)) return [code, code, code];
  throw new Error(`touche inconnue : ${code}`);
};

export interface KeySpec {
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
  /** the physical key; for a typed character, its place on AZERTY */
  code: string;
  /** the character typed, for a key matched by it */
  typed?: string;
}
/** « KeyG », « S-KeyG » (Maj), « A- » (Alt), « C- » (Cmd / Ctrl), « 'm » (the character typed). */
export function parseKey(s: string): KeySpec {
  let t = s.trim();
  const k: KeySpec = { shift: false, alt: false, ctrl: false, code: "" };
  for (;;) {
    if (t.startsWith("S-")) k.shift = true;
    else if (t.startsWith("A-")) k.alt = true;
    else if (t.startsWith("C-")) k.ctrl = true;
    else break;
    t = t.slice(2);
  }
  if (t.startsWith("'")) {
    k.typed = t.slice(1);
    k.code = TYPED[k.typed]?.[0] ?? (/^[a-z]$/.test(k.typed) ? `Key${k.typed.toUpperCase()}` : "");
    if (!k.code && k.typed !== "?") throw new Error(`caractère inconnu : ${s}`);
  } else {
    labels(t);
    k.code = t;
  }
  return k;
}
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const text = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** A key drawn. */
export function kbd(spec: string): string {
  const k = parseKey(spec);
  const [mac, pc, qw] = k.typed ? ([k.typed, k.typed, k.typed].map((c) => c.toUpperCase()) as [string, string, string]) : labels(k.code);
  const cap =
    mac === pc && pc === qw
      ? `<kbd>${text(mac)}</kbd>`
      : `<kbd class="kl" data-mac="${attr(mac)}" data-pc="${attr(pc)}" data-qw="${attr(qw)}">${text(mac)}</kbd>`;
  const mods = [k.ctrl ? "<kbd>Cmd/Ctrl</kbd>" : "", k.alt ? "<kbd>Alt</kbd>" : "", k.shift ? "<kbd>Maj</kbd>" : ""].filter(Boolean);
  return mods.length ? `<span class="combo">${mods.join("")}${cap}</span>` : cap;
}

/** Is « what » (« jetSystem:ab », « gear », « held:pitchDown ») what the game does with that key? Null: yes; else why not. */
export function keyMismatch(spec: string, what: string): string | null {
  const k = parseKey(spec);
  const [action, arg] = what.split(":") as [string, string | undefined];
  if (action === "held" && arg) {
    const codes: Record<string, string[]> = {
      throttleUp: ["ShiftLeft", "ShiftRight", "ArrowUp"],
      throttleDown: ["AltLeft", "AltRight", "ArrowDown"],
    };
    const def = HELD_DEFAULTS[arg as keyof typeof HELD_DEFAULTS];
    if (!def) return `axe tenu inconnu : ${arg}`;
    const ok = codes[arg]?.includes(k.code) || def === k.code;
    return ok ? null : `${arg} est sur ${def}, pas sur ${k.code}`;
  }
  const same = BINDINGS.filter((b) => b.do === action && (arg === undefined || b.arg === arg));
  if (!same.length) return `aucune action « ${what} » dans src/input/keymap.ts`;
  const hit = same.some(
    (b) =>
      (b.shift === undefined || b.shift === k.shift) &&
      (b.code
        ? b.code.includes(k.code)
        : b.key!.some((c) => c === (k.typed ?? k.code) || (k.typed === undefined && c.length === 1 && k.code === `Key${c.toUpperCase()}`))),
  );
  if (hit) return null;
  const said = same.map((b) => `${b.shift ? "Maj+" : ""}${(b.code ?? b.key ?? []).join("/")}`).join(", ");
  return `« ${what} » est sur ${said}`;
}

// ---- the interface's words -----------------------------------------------------------------------------------------------------

const plain = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;|[\u00a0\u202f]/g, " ")
    .replace(/[’`]/g, "'")
    .replace(/\s*[▸▾→]\s*$/, "")
    .replace(/[\s.:…]+$/, "")
    .trim()
    .toLowerCase();
let french: Set<string> | null = null;
/** Every French text the game can show: the dictionaries' (src/i18n/fr*.ts) and the « fr: » of a { fr, en } anywhere in src/. */
export function gameWords(): Set<string> {
  if (french) return french;
  french = new Set();
  const str = `"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`(?:[^\`\\\\]|\\\\.)*\``;
  const add = (q: string) => french!.add(plain(q.slice(1, -1).replace(/\\(["'`])/g, "$1")));
  for (const f of new Bun.Glob("src/**/*.ts").scanSync({ cwd: ROOT })) {
    const t = readFileSync(join(ROOT, f), "utf8");
    const re = /^src\/i18n\/fr/.test(f) ? new RegExp(`(?::|=>)\\s*(${str})`, "g") : new RegExp(`\\bfr:\\s*(${str})`, "g");
    for (const m of t.matchAll(re)) add(m[1]!);
  }
  return french;
}
/** The words in bold of a source: what a guide calls by its name on the screen — those the game shows, and the others. */
export function boldWords(src: string): { shown: string[]; others: string[] } {
  const words = [...new Set([...src.matchAll(/<b>([\s\S]*?)<\/b>/g)].map((m) => m[1]!.replace(/\s+/g, " ").trim()))].filter(
    (w) => !/<k[ >]/.test(w),
  );
  const game = gameWords();
  return { shown: words.filter((w) => game.has(plain(w))), others: words.filter((w) => !game.has(plain(w))) };
}
/** The words each guide was seen to take from the game (written with the pages): one the game no longer shows is a guide to correct. */
export const LABELS = join(SRC, "libelles.json");

// ---- the tags ------------------------------------------------------------------------------------------------------------------

type Attrs = Record<string, string>;
const attrsOf = (s: string): Attrs => {
  const o: Attrs = {};
  for (const m of s.matchAll(/([a-zà-ü-]+)(?:="([^"]*)")?/gi)) o[m[1]!] = m[2] ?? "";
  return o;
};
const children = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => ({
    a: attrsOf(m[1] ?? ""),
    html: m[2]!.trim(),
  }));

/** The width and height an AVIF, WebP, PNG or JPEG file says (the page keeps the place of the image before it loads). */
export function imageSize(file: string): [number, number] | null {
  const b = readFileSync(file);
  if (b.subarray(1, 4).toString("latin1") === "PNG") return [b.readUInt32BE(16), b.readUInt32BE(20)];
  const ispe = b.indexOf("ispe", 0, "latin1");
  if (b.subarray(4, 8).toString("latin1") === "ftyp" && ispe > 0) return [b.readUInt32BE(ispe + 8), b.readUInt32BE(ispe + 12)];
  if (b.subarray(8, 12).toString("latin1") === "WEBP") {
    const kind = b.subarray(12, 16).toString("latin1");
    if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === "VP8L") {
      const v = b.readUInt32LE(21);
      return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)];
    }
  }
  if (b[0] === 0xff && b[1] === 0xd8)
    for (let i = 2; i < b.length - 9; ) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const m = b[i + 1]!;
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  return null;
}

export interface Built {
  html: string;
  problems: string[];
  images: string[];
}

const ROWS: [string, number, string?][][] = [
  [["Escape", 1.5], ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 1.125] as [string, number])],
  [
    ["Backquote", 1],
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [`Digit${n}`, 1] as [string, number]),
    ["Minus", 1],
    ["Equal", 1],
    ["Backspace", 2, "⌫"],
  ],
  [
    ["Tab", 1.5],
    ...[..."QWERTYUIOP"].map((c) => [`Key${c}`, 1] as [string, number]),
    ["BracketLeft", 1],
    ["BracketRight", 1],
    ["Enter", 1.5],
  ],
  [
    ["CapsLock", 1.75, "Verr."],
    ...[..."ASDFGHJKL"].map((c) => [`Key${c}`, 1] as [string, number]),
    ["Semicolon", 1],
    ["Quote", 1],
    ["Backslash", 2.25],
  ],
  [
    ["ShiftLeft", 1.25],
    ["IntlBackslash", 1],
    ...[..."ZXCVBNM"].map((c) => [`Key${c}`, 1] as [string, number]),
    ["Comma", 1],
    ["Period", 1],
    ["Slash", 1],
    ["ShiftRight", 2.75, "Maj"],
  ],
  [
    ["ControlLeft", 1.5, "Ctrl"],
    ["AltLeft", 1.5],
    ["Space", 6],
    ["AltRight", 1.5, "Alt"],
    ["ArrowLeft", 1.125],
    ["ArrowUp", 1.125],
    ["ArrowDown", 1.125],
    ["ArrowRight", 1.125],
  ],
];

export const DISPOSITIONS = ["mac", "pc", "qw"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];
/** The rows as a keyboard has them. A French Apple keyboard (ISO) has @ under Esc and < beside W, and gives their codes the other way
 *  round (Chrome: IntlBackslash for @, Backquote for <): those two change places there, and there only. */
export function drawnRows(disp: Disposition): [string, number, string?][][] {
  if (disp !== "mac") return ROWS;
  const swap: Record<string, string> = { Backquote: "IntlBackslash", IntlBackslash: "Backquote" };
  return ROWS.map((r) => r.map(([c, ...x]) => [swap[c] ?? c, ...x] as [string, number, string?]));
}
/** What a drawn key says, by its row and rank (tests/guides.test.ts). */
export const drawnLabel = (disp: Disposition, row: number, rank: number) =>
  labels(drawnRows(disp)[row]![rank]![0])[DISPOSITIONS.indexOf(disp)]!;

const FAMILLES: Record<string, string> = {
  vol: "Piloter",
  moteur: "Poussée",
  config: "Configuration",
  auto: "Automatismes",
  nav: "Navigation et plan",
  combat: "Combat",
  systeme: "Systèmes",
  vue: "Vues et caméra",
  jeu: "Jeu et interface",
};

const AGRANDIR = '<button type="button" class="agrandir">Agrandir</button>';
/** The same on a plate, in the corner that hides no point: the first of the four that has none near it (a phone's sizes), else the one
 *  whose nearest is the farthest. */
export function agrandirAt(points: [number, number][]): string {
  const corners = ["", "bas", "bas gauche", "gauche"];
  const near = corners.map((c) =>
    Math.min(9, ...points.map(([x, y]) => Math.max((c.includes("gauche") ? x : 100 - x) / 32, (c.includes("bas") ? 100 - y : y) / 26))),
  );
  const free = near.findIndex((d) => d > 1);
  const c = corners[free >= 0 ? free : near.indexOf(Math.max(...near))]!;
  return c ? AGRANDIR.replace('"agrandir"', `"agrandir ${c}"`) : AGRANDIR;
}

/** The pad's controls: its place on the drawing [%], its Xbox and PlayStation names. */
const PAD: Record<string, [number, number, string, string]> = {
  LT: [21, 4, "LT", "L2"],
  LB: [21, 14, "LB", "L1"],
  RT: [79, 4, "RT", "R2"],
  RB: [79, 14, "RB", "R1"],
  LS: [21, 37, "Stick gauche", "Stick gauche"],
  L3: [28.5, 44.5, "Clic stick gauche", "L3"],
  RS: [63, 61, "Stick droit", "Stick droit"],
  R3: [70.5, 68.5, "Clic stick droit", "R3"],
  UP: [37, 53, "Croix ↑", "Croix ↑"],
  DOWN: [37, 69, "Croix ↓", "Croix ↓"],
  LEFT: [32.5, 61, "Croix ←", "Croix ←"],
  RIGHT: [41.5, 61, "Croix →", "Croix →"],
  VIEW: [43, 35, "View", "Create"],
  MENU: [57, 35, "Menu", "Options"],
  A: [79, 48, "A", "✕"],
  B: [85.5, 37, "B", "○"],
  X: [72.5, 37, "X", "□"],
  Y: [79, 26, "Y", "△"],
};

/** The guides not published yet: the cards of the home page's source with « a-venir » (<g-carte id="lander" niveau="…" a-venir>). */
export function upcoming(): Set<string> {
  const f = join(SRC, "index.html");
  const cards = existsSync(f) ? readFileSync(f, "utf8").matchAll(/<g-carte\s+([^>]*)>/g) : [];
  return new Set([...cards].map((m) => attrsOf(m[1]!)).flatMap((a) => (a["a-venir"] !== undefined && a.id ? [a.id] : [])));
}

export function buildGuide(id: string, venir = upcoming()): Built {
  const problems: string[] = [];
  const images: string[] = [];
  const guide = GUIDES.find((g) => g.id === id) ?? { id, nom: "Guides de pilotage", genre: "" };
  const file = join(SRC, `${id}.html`);
  let src = readFileSync(file, "utf8");
  // the head's figures, in the source's first comment: <!-- titre: … | resume: … -->
  const meta: Record<string, string> = {};
  src = src.replace(/^\s*<!--([\s\S]*?)-->/, (_, m: string) => {
    for (const line of m.split("\n")) {
      const at = line.indexOf(":");
      if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    return "";
  });
  for (const k of ["titre", "resume", "heros"]) if (!meta[k]) problems.push(`${id}: l'en-tête n'a pas « ${k} »`);
  // the shared chapters
  src = src.replace(/<g-inclure\s+([^>]*?)\/?>(?:<\/g-inclure>)?/g, (_, a: string) => {
    const at = attrsOf(a);
    const f = join(SRC, "commun", `${at.f}.html`);
    if (!existsSync(f)) {
      problems.push(`${id}: chapitre commun manquant « ${at.f} »`);
      return "";
    }
    let h = readFileSync(f, "utf8");
    // (a shared passage for some craft only: <g-pour x="ranger lander">…</g-pour>, or all but some: sauf="…")
    h = h.replace(/<g-pour\s+([^>]*)>([\s\S]*?)<\/g-pour>/g, (_all, b: string, inner: string) => {
      const c = attrsOf(b);
      const inX = (s?: string) => !!s?.split(/\s+/).includes(id);
      return (c.x !== undefined ? inX(c.x) : !inX(c.sauf)) ? inner : "";
    });
    return h.replaceAll("{{nom}}", guide.nom).replaceAll("{{id}}", id);
  });
  src = src.replace(/<!--[\s\S]*?-->/g, "");
  const source = src;

  const img = (path: string, alt: string, extra = "") => {
    if (!alt) problems.push(`${id}: image sans texte de remplacement : ${path}`);
    const f = join(GUIDES_DIR, path);
    images.push(path);
    if (!existsSync(f)) {
      problems.push(`${id}: image manquante : ${path}`);
      return `<img src="${attr(path)}" alt="${attr(alt)}" ${extra}>`;
    }
    const s = imageSize(f);
    if (!s) problems.push(`${id}: image illisible : ${path}`);
    return `<img src="${attr(path)}" alt="${attr(alt)}" ${s ? `width="${s[0]}" height="${s[1]}"` : ""} ${extra}>`;
  };
  const keyOk = (spec: string, what: string | undefined, where: string) => {
    if (what === undefined) return;
    for (const w of what.split(/\s+/).filter(Boolean)) {
      const why = keyMismatch(spec, w);
      if (why) problems.push(`${id}: ${where}, touche ${spec} : ${why}`);
    }
  };

  // ---- the plate: an image and its numbered points
  src = src.replace(/<g-planche\s+([^>]*)>([\s\S]*?)<\/g-planche>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    const pts = children(inner, "p-t");
    if (!pts.length) problems.push(`${id}: planche sans repère (${at.src})`);
    pts.forEach((p) => {
      const [x, y] = (p.a.at ?? "").split(",").map(Number);
      if (!(x! >= 0 && x! <= 100 && y! >= 0 && y! <= 100)) problems.push(`${id}: repère mal placé « ${p.a.nom} » (${at.src})`);
      if (!p.a.nom) problems.push(`${id}: repère sans nom (${at.src})`);
    });
    return `<figure class="planche${at.cote !== undefined ? " cote" : ""}" ${at.id ? `id="${at.id}"` : ""}>
<div class="pl-vue"><div class="pl-image">${img(at.src!, at.alt ?? "", 'loading="lazy" decoding="async"')}${agrandirAt(pts.map((p) => (p.a.at ?? "").split(",").map(Number) as [number, number]))}
${pts.map((p, i) => `<button class="pin" type="button" style="left:${p.a.at!.split(",")[0]}%;top:${p.a.at!.split(",")[1]}%" data-i="${i}" aria-label="${attr(`${i + 1}. ${p.a.nom ?? ""}`)}">${i + 1}</button>`).join("")}</div></div>
<ol class="pl-liste">${pts.map((p, i) => `<li data-i="${i}"><b>${p.a.nom}</b><span>${p.html}</span></li>`).join("")}</ol>
${at.legende ? `<figcaption>${at.legende}</figcaption>` : ""}</figure>`;
  });
  // ---- a craft's card (the home page): its opening image, its name to its guide, its difficulty; « a-venir »: said so, no link to it
  src = src.replace(/<g-carte\s+([^>]*)>([\s\S]*?)<\/g-carte>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    const g = GUIDES.find((x) => x.id === at.id);
    if (!g) problems.push(`${id}: carte d'un appareil inconnu « ${at.id} »`);
    const later = venir.has(at.id ?? "");
    const src2 = `img/${at.id}/${at.image ?? "heros"}.avif`;
    // (a picture that leads to its guide, not one to look at larger)
    const shown = existsSync(join(GUIDES_DIR, src2)) || !later;
    const im = shown ? img(src2, at.alt ?? "", 'loading="lazy" decoding="async"') : "";
    const pic = im && !later ? `<a href="${at.id}.html">${im}</a>` : im;
    const name = later ? (g?.nom ?? "") : `<a href="${at.id}.html">${g?.nom ?? ""}</a>`;
    return `<figure class="carte">${pic}<figcaption><b>${name}</b> <span class="tag">${later ? "Guide à venir" : (at.niveau ?? "")}</span><br>${inner.trim()}</figcaption></figure>`;
  });
  // ---- a figure, and a pair or a row of them
  src = src.replace(/<g-fig\s+([^>]*)>([\s\S]*?)<\/g-fig>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    return `<figure class="fig${at.large !== undefined ? " large" : ""}"><div class="fig-vue">${img(at.src!, at.alt ?? "", 'loading="lazy" decoding="async"')}${AGRANDIR}</div>${inner.trim() ? `<figcaption>${inner.trim()}</figcaption>` : ""}</figure>`;
  });
  // ---- a detail of an image, seen larger beside it (« at » : x, y, width, height, in % of it) : the same file, no other
  src = src.replace(/<g-zoom\s+([^>]*)>([\s\S]*?)<\/g-zoom>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    const [x, y, w, h] = (at.at ?? "").split(",").map(Number) as [number, number, number, number];
    const size = existsSync(join(GUIDES_DIR, at.src ?? "")) ? imageSize(join(GUIDES_DIR, at.src!)) : null;
    if (!(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 100 && y + h <= 100))
      problems.push(`${id}: détail mal cadré « ${at.at} » (${at.src})`);
    const ratio = size ? `${Math.round((size[0] * w) / 100)}/${Math.round((size[1] * h) / 100)}` : "16/9";
    const place = `width:${(10000 / w).toFixed(2)}%;left:${((-x / w) * 100).toFixed(2)}%;top:${((-y / h) * 100).toFixed(2)}%`;
    return `<figure class="zoom"><div class="zoom-vue" style="aspect-ratio:${ratio}">${img(at.src!, at.alt ?? "", `loading="lazy" decoding="async" style="${place}"`)}</div>${inner.trim() ? `<figcaption>${inner.trim()}</figcaption>` : ""}</figure>`;
  });
  src = src.replace(/<g-rang(?:\s+[^>]*)?>/g, '<div class="rang">').replaceAll("</g-rang>", "</div>");
  // ---- a drawing (inline SVG) and its caption
  src = src.replace(/<g-schema\s+([^>]*)>([\s\S]*?)<\/g-schema>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    if (!/role="img"/.test(inner)) inner = inner.replace("<svg", `<svg role="img" aria-label="${attr(at.alt ?? at.legende ?? "")}"`);
    return `<figure class="schema"><div class="defile">${inner.trim()}</div>${at.legende ? `<figcaption>${at.legende}</figcaption>` : ""}</figure>`;
  });
  // ---- the keyboard
  src = src.replace(/<g-clavier\s*([^>]*)>([\s\S]*?)<\/g-clavier>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    const rows = children(inner, "t").map((t) => ({ ...t, keys: (t.a.k ?? "").split(/\s+/).filter(Boolean) }));
    for (const r of rows) {
      if (!FAMILLES[r.a.c ?? ""]) problems.push(`${id}: famille de touche inconnue « ${r.a.c} » (${r.a.k})`);
      if (r.a.do === undefined && r.a.src === undefined) problems.push(`${id}: touche ${r.a.k} sans « do » ni « src »`);
      if (r.a.src && !existsSync(join(ROOT, r.a.src))) problems.push(`${id}: touche ${r.a.k} : source absente ${r.a.src}`);
      const dos = (r.a.do ?? "").split(/\s+/).filter(Boolean);
      // (one action a key, in order; or one action for all the keys)
      r.keys.forEach((k, i) => {
        parseKey(k);
        const d = dos.length === r.keys.length ? dos[i] : dos.length === 1 ? dos[0] : undefined;
        if (dos.length && !d) problems.push(`${id}: touches ${r.a.k} : ${dos.length} « do » pour ${r.keys.length} touches`);
        keyOk(k, d, "clavier");
      });
    }
    const keys = (disp: Disposition) => {
      const n = DISPOSITIONS.indexOf(disp);
      const uses = new Map<string, { plain: number[]; shift: number[] }>();
      rows.forEach((r, i) => {
        for (const s of r.keys) {
          const k = parseKey(s);
          // (a key matched by its character lies elsewhere on QWERTY)
          if (disp === "qw" && k.typed && TYPED[k.typed]) k.code = TYPED[k.typed]![1];
          const u = uses.get(k.code) ?? { plain: [], shift: [] };
          (k.shift ? u.shift : u.plain).push(i);
          uses.set(k.code, u);
        }
      });
      const cap = ([code, w, short]: [string, number, string?]) => {
        const u = uses.get(code);
        const c1 = u?.plain.length ? rows[u.plain[0]!]!.a.c : "";
        const c2 = u?.shift.length ? rows[u.shift[0]!]!.a.c : "";
        const lab = `<span>${text(short ?? labels(code)[n]!)}</span>`;
        if (!u) return `<span class="kc" style="flex:${w}">${lab}</span>`;
        const list = [...u.plain, ...u.shift].join(" ");
        return `<button type="button" class="kc on" style="flex:${w}" data-c="${c1 || c2}" ${c2 ? `data-s="${c2}"` : ""} data-r="${list}">${lab}${c2 ? "<i></i>" : ""}</button>`;
      };
      return drawnRows(disp)
        .map((r) => `<div>${r.map(cap).join("")}</div>`)
        .join("");
    };
    const fam = Object.keys(FAMILLES).filter((f) => rows.some((r) => r.a.c === f));
    return `<div class="clavier" ${at.id ? `id="${at.id}"` : ""}>
<div class="cl-tete">${at.titre ? `<h4>${at.titre}</h4>` : ""}<p>Touchez une touche colorée pour lire ce qu'elle fait. Un point dans le coin : elle agit aussi avec <kbd>Maj</kbd>.</p></div>
<div class="defile">${DISPOSITIONS.map((d) => `<div class="cl-touches ${d}">${keys(d)}</div>`).join("")}</div>
<p class="cl-glisse">Faites glisser le clavier : il continue sur le côté.</p>
<p class="cl-dit" role="status" aria-live="polite">Aucune touche choisie.</p>
<div class="cl-familles">${fam
      .map(
        (f) =>
          `<section data-c="${f}"><h5>${FAMILLES[f]}</h5><dl>${rows
            .map((r, i) =>
              r.a.c === f
                ? `<div data-i="${i}"><dt>${r.keys.map(kbd).join(" ")}${r.a.tenu !== undefined ? "<small>tenue</small>" : ""}</dt><dd>${r.html}</dd></div>`
                : "",
            )
            .join("")}</dl></section>`,
      )
      .join("")}</div></div>`;
  });
  // ---- the pad
  src = src.replace(/<g-manette\s*([^>]*)>([\s\S]*?)<\/g-manette>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    const rows = children(inner, "b-t");
    rows.forEach((r) => {
      for (const b of (r.a.b ?? "").split(/\s+/)) if (!PAD[b]) problems.push(`${id}: bouton de manette inconnu « ${b} »`);
    });
    const used = new Map<string, number>();
    rows.forEach((r, i) => {
      for (const b of (r.a.b ?? "").split(/\s+/)) if (!used.has(b)) used.set(b, i);
    });
    const spots = new Map<string, string>();
    for (const [b, i] of used) {
      const p = PAD[b];
      if (!p) continue;
      const at2 = `${p[0]},${p[1]}`;
      if (!spots.has(at2))
        spots.set(at2, `<button type="button" class="pin" style="left:${p[0]}%;top:${p[1]}%" data-i="${i}">${i + 1}</button>`);
    }
    return `<div class="manette">${at.titre ? `<h4>${at.titre}</h4>` : ""}<div class="mn-corps"><div class="mn-dessin"><svg viewBox="0 0 400 300" aria-hidden="true">
<rect class="mn-g" x="52" y="2" width="64" height="24" rx="9"/><rect class="mn-g" x="284" y="2" width="64" height="24" rx="9"/>
<rect class="mn-g" x="46" y="31" width="80" height="20" rx="8"/><rect class="mn-g" x="274" y="31" width="80" height="20" rx="8"/>
<path class="mn-c" d="M96 58C62 58 44 74 34 112C22 158 10 214 18 256C24 286 52 292 72 270L112 226C118 220 126 217 134 217H266C274 217 282 220 288 226L328 270C348 292 376 286 382 256C390 214 378 158 366 112C356 74 338 58 304 58C286 58 280 66 266 66H134C120 66 114 58 96 58Z"/>
<circle class="mn-b" cx="84" cy="111" r="27"/><circle class="mn-s" cx="84" cy="111" r="17"/><circle class="mn-b" cx="252" cy="183" r="27"/><circle class="mn-s" cx="252" cy="183" r="17"/>
<path class="mn-b" d="M139 150h18v24h24v18h-24v24h-18v-24h-24v-18h24z"/>
<circle class="mn-b" cx="316" cy="78" r="13"/><circle class="mn-b" cx="316" cy="144" r="13"/><circle class="mn-b" cx="290" cy="111" r="13"/><circle class="mn-b" cx="342" cy="111" r="13"/>
<rect class="mn-b" x="160" y="98" width="24" height="14" rx="7"/><rect class="mn-b" x="216" y="98" width="24" height="14" rx="7"/></svg>${[...spots.values()].join("")}</div>
<ol class="mn-liste">${rows
      .map((r, i) => {
        const bs = (r.a.b ?? "")
          .split(/\s+/)
          .map((b) => PAD[b])
          .filter(Boolean) as [number, number, string, string][];
        const x = bs.map((b) => b[2]).join(" · ");
        const p = bs.map((b) => b[3]).join(" · ");
        return `<li data-i="${i}"><b>${text(x)}${p !== x ? `<small>${text(p)}</small>` : ""}</b><span>${r.html}</span></li>`;
      })
      .join("")}</ol></div></div>`;
  });
  // ---- a check-list: its lines ticked, kept in the browser
  let nCheck = 0;
  src = src.replace(/<g-liste\s+([^>]*)>([\s\S]*?)<\/g-liste>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    const key = `${id}.${at.id ?? `l${nCheck}`}`;
    nCheck++;
    const lines = children(inner, "l");
    if (!lines.length) problems.push(`${id}: liste vide « ${at.titre} »`);
    return `<div class="liste" ${at.id ? `id="${at.id}"` : ""} data-cle="${attr(key)}"><div class="li-tete"><h4>${at.titre ?? "Liste"}</h4>${at.quand ? `<p>${at.quand}</p>` : ""}<button type="button" class="li-raz">Tout décocher</button></div>
<ol>${lines
      .map((l, i) => {
        const why = l.html.match(/<pq>([\s\S]*?)<\/pq>/)?.[1];
        const body = l.html.replace(/<pq>[\s\S]*?<\/pq>/, "").trim();
        const cid = `${key}.${i}`.replace(/[^\w.-]/g, "-");
        return `<li><input type="checkbox" id="${cid}"><label for="${cid}"><span class="li-quoi">${body}</span>${l.a.r ? `<span class="li-rep">${l.a.r}</span>` : ""}</label>${why ? `<p class="li-pq">${why}</p>` : ""}</li>`;
      })
      .join("")}</ol></div>`;
  });
  // ---- the steps of a lesson
  src = src.replace(/<g-etapes(?:\s+[^>]*)?>/g, '<ol class="etapes">').replaceAll("</g-etapes>", "</ol>");
  src = src.replace(/<voir>([\s\S]*?)<\/voir>/g, '<p class="voir"><b>Vous devez voir</b> $1</p>');
  // ---- the notes
  const NOTES: Record<string, string> = {
    astuce: "Astuce",
    attention: "Attention",
    danger: "Danger",
    reel: "Dans la réalité",
    jeu: "Dans le jeu",
  };
  src = src.replace(/<g-note\s+([^>]*)>([\s\S]*?)<\/g-note>/g, (_, a: string, inner: string) => {
    const at = attrsOf(a);
    if (!NOTES[at.type ?? ""]) problems.push(`${id}: note de type inconnu « ${at.type} »`);
    return `<aside class="note ${at.type}"><b>${at.titre ?? NOTES[at.type ?? ""] ?? ""}</b><div>${inner.trim()}</div></aside>`;
  });
  // ---- key figures
  src = src.replace(/<g-chiffres>([\s\S]*?)<\/g-chiffres>/g, (_, inner: string) => {
    const c = children(inner, "c-t");
    return `<dl class="chiffres">${c.map((x) => `<div><dt>${x.a.nom}</dt><dd>${x.html}</dd></div>`).join("")}</dl>`;
  });
  // ---- the questions
  src = src.replace(/<g-quiz>([\s\S]*?)<\/g-quiz>/g, (_, inner: string) => {
    const q = children(inner, "q-t");
    return `<div class="quiz">${q.map((x) => `<details><summary>${x.a.q}</summary><div>${x.html}</div></details>`).join("")}</div>`;
  });
  // ---- a word explained where it is read
  src = src.replace(
    /<g-mot\s+def="([^"]*)">([\s\S]*?)<\/g-mot>/g,
    (_, d: string, w: string) => `<button type="button" class="mot" data-def="${attr(d)}">${w}</button>`,
  );
  // ---- the tables: scrolled alone on a phone
  src = src.replace(
    /<table([^>]*)>([\s\S]*?)<\/table>/g,
    (_, a: string, inner: string) => `<div class="defile tableau"><table${a}>${inner}</table></div>`,
  );
  // ---- the keys in the text (<k>KeyG</k>, <k do="gear">KeyG</k>)
  src = src.replace(/<k(\s[^>]*)?>([^<]*)<\/k>/g, (_, a: string | undefined, spec: string) => {
    try {
      const d = attrsOf(a ?? "").do;
      if (d) keyOk(spec.replace(/&#39;|’/g, "'"), d, "texte");
      return kbd(spec.replace(/&#39;|’/g, "'"));
    } catch (e) {
      problems.push(`${id}: ${(e as Error).message}`);
      return spec;
    }
  });
  // (a word the game no longer shows; a menu's old name)
  const seen: Record<string, string[]> = existsSync(LABELS) ? JSON.parse(readFileSync(LABELS, "utf8")) : {};
  const game = gameWords();
  const bold = boldWords(source);
  for (const w of seen[id] ?? [])
    if (bold.others.includes(w)) problems.push(`${id}: « ${w} » n'est plus un texte affiché par le jeu (src/i18n, fr:)`);
  if (/<b>\s*Paramètres/.test(source) && !game.has("paramètres")) problems.push(`${id}: « Paramètres » : le jeu affiche « Réglages »`);
  // (a guide to come: its name without a link, wherever a page names it)
  src = src.replace(/<a href="([a-z0-9]+)\.html(?:#[^"]*)?">([\s\S]*?)<\/a>/g, (all, to: string, inner: string) =>
    venir.has(to) ? `${inner} (à venir)` : all,
  );
  const left = src.match(/<(g-[a-z]+|p-t|b-t|c-t|q-t|voir|pq)\b[^>]*>/);
  if (left) problems.push(`${id}: balise du kit mal écrite ou mal fermée : ${left[0]}`);
  if (/\{\{/.test(src)) problems.push(`${id}: gabarit non remplacé`);

  // ---- the chapters (their id and title: the contents)
  const chapters = [...src.matchAll(/<section\s+id="([^"]+)"([^>]*)>\s*<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<section\s+id="|$)/g)].map(
    (m) => ({
      id: m[1]!,
      court: attrsOf(m[2]!).court ?? m[3]!.replace(/<[^>]+>/g, ""),
      subs: [...m[4]!.matchAll(/<h3\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/h3>/g)].map((s) => ({ id: s[1]!, t: s[2]!.replace(/<[^>]+>/g, "") })),
    }),
  );
  const ids = [...src.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!);
  for (const d of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problems.push(`${id}: identifiant en double « ${d} »`);
  for (const m of src.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(m[1]!)) problems.push(`${id}: ancre absente « #${m[1]} »`);
  for (const m of src.matchAll(/href="([^"#:]+)(?:#[^"]*)?"/g))
    if (!existsSync(join(GUIDES_DIR, m[1]!)) && !GUIDES.some((g) => `${g.id}.html` === m[1])) problems.push(`${id}: lien mort « ${m[1]} »`);

  const isIndex = id === "index";
  const nav = isIndex
    ? ""
    : `<nav class="sommaire" id="sommaire" aria-label="Sommaire"><ol>${chapters
        .map(
          (c) =>
            `<li><a href="#${c.id}">${c.court}</a>${c.subs.length ? `<ol>${c.subs.map((s) => `<li><a href="#${s.id}">${s.t}</a></li>`).join("")}</ol>` : ""}</li>`,
        )
        .join("")}</ol></nav>`;
  const autres = `<nav class="autres" aria-label="Les autres guides">${GUIDES.filter((g) => g.id !== id && !venir.has(g.id))
    .map((g) => `<a href="${g.id}.html"><b>${g.nom}</b><span>${g.genre}</span></a>`)
    .join("")}</nav>`;
  const heros = meta.heros ? img(meta.heros, meta.herosalt ?? guide.nom, 'fetchpriority="high"') : "";
  const html = `<!doctype html>
<html lang="fr" data-guide="${id}">
<head>
<!-- Page fabriquée par scripts/build-guides.ts depuis docs/guides/_src/${id}.html : modifier la source, pas cette page. -->
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.onglet ?? `Guide ${guide.nom}`}</title>
<meta name="description" content="${attr(meta.resume ?? "")}">
<link rel="preload" href="fonts/rajdhani-700-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="guide.css">
</head>
<body>
<a class="saut" href="#contenu">Aller au contenu</a>
<header class="barre">
<a class="marque" href="index.html">Guides de pilotage</a>
${isIndex ? "" : `<button type="button" class="b-sommaire" aria-expanded="false" aria-controls="sommaire">Sommaire</button><span class="ici" aria-hidden="true"></span>`}
<div class="outils">
${isIndex ? "" : `<label class="cherche"><span class="hors">Chercher dans le guide</span><input id="cherche" type="search" placeholder="Chercher dans le guide" autocomplete="off"></label>`}
<label class="disposition"><span>Clavier</span><select id="disposition"><option value="mac">AZERTY Mac</option><option value="pc">AZERTY PC</option><option value="qw">QWERTY</option></select></label>
</div>
</header>
<div class="resultats" id="resultats" hidden></div>
<div class="heros">${heros}<div class="heros-texte"><h1>${meta.titre ?? guide.nom}</h1><p>${meta.resume ?? ""}</p></div></div>
<div class="corps">${nav}<main id="contenu">
${src.trim()}
</main></div>
<footer class="pied">${isIndex ? "" : `<h2>Les autres guides</h2>${autres}`}<p>Guide de KERR, à jour du ${meta.date ?? "28 décembre 2026"}. Toutes les images viennent du jeu. <a href="../../">Ouvrir le jeu</a></p></footer>
<script src="guide.js"></script>
</body>
</html>
`;
  return { html, problems, images };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const only = args.filter((a) => !a.startsWith("--"));
  const all = ["index", ...GUIDES.map((g) => g.id)];
  const ids = (only.length ? only : all).filter((id) => {
    if (existsSync(join(SRC, `${id}.html`))) return true;
    console.log(`${id}: pas encore de source`);
    return false;
  });
  let bad = 0;
  // the words in bold the game does not show under that spelling: emphasis, or a label to correct — read them
  if (args.includes("--libelles")) {
    for (const id of ids) {
      const t = readFileSync(join(SRC, `${id}.html`), "utf8");
      const { shown, others } = boldWords(t);
      console.log(`${id} : ${shown.length} libellés du jeu ; ${others.length} autres textes en gras :\n   ${others.join(" | ")}`);
    }
    process.exit(0);
  }
  if (!check) {
    const all: Record<string, string[]> = existsSync(LABELS) ? JSON.parse(readFileSync(LABELS, "utf8")) : {};
    const common = join(SRC, "commun/autour.html");
    for (const id of ids) {
      const t = readFileSync(join(SRC, `${id}.html`), "utf8") + (existsSync(common) ? readFileSync(common, "utf8") : "");
      const { shown, others } = boldWords(t);
      // (a word recorded and lost stays recorded while the source still has it: the check must see it)
      all[id] = [...new Set([...shown, ...(all[id] ?? []).filter((w) => others.includes(w))])].sort();
    }
    writeFileSync(LABELS, `${JSON.stringify(Object.fromEntries(Object.entries(all).sort()), null, 1)}\n`);
  }
  for (const id of ids) {
    const b = buildGuide(id);
    const out = join(GUIDES_DIR, `${id}.html`);
    const now = existsSync(out) ? readFileSync(out, "utf8") : "";
    if (check && now !== b.html) b.problems.push(`${id}: page à refaire (bun scripts/build-guides.ts ${id})`);
    if (!check) writeFileSync(out, b.html);
    const kb =
      [...new Set(b.images)].reduce((s, i) => s + (existsSync(join(GUIDES_DIR, i)) ? statSync(join(GUIDES_DIR, i)).size : 0), 0) / 1000;
    const words = b.html
      .replace(/<(script|style)[\s\S]*?<\/\1>/g, "")
      .replace(/<[^>]+>/g, " ")
      .split(/\s+/).length;
    console.log(`${b.problems.length ? "✗" : "✓"} ${id} : ${words} mots, ${new Set(b.images).size} images (${kb.toFixed(0)} Ko)`);
    for (const p of b.problems) console.log(`   ${p}`);
    bad += b.problems.length;
  }
  if (!only.length) {
    const used = new Set(ids.flatMap((id) => buildGuide(id).images));
    const dir = join(GUIDES_DIR, "img");
    if (existsSync(dir))
      for (const f of readdirSync(dir, { recursive: true }) as string[])
        if (/\.(avif|webp|jpg|png)$/.test(f) && !used.has(`img/${f}`)) console.log(`   image inutilisée : img/${f}`);
  }
  if (bad) process.exit(1);
}
