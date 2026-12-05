// The GIS viewer's XML reader (docs/PLAN-GIS-VIEWER-AAA.md G0): a small parser for the documents a GIS source sends —
// KML, the WMS and WMTS capabilities, the service exceptions, a GetFeatureInfo answer. Pure (no DOM: a Web Worker has
// no DOMParser), so the same code runs on the page, in a worker and under `bun test`.
//
// What it reads: elements, attributes, text, CDATA, comments and processing instructions skipped, the five predefined
// entities and numeric references. What it refuses by construction: a DTD's entities (a <!DOCTYPE> is skipped whole,
// its internal subset never expanded — no "billion laughs"), so a hostile file costs at most its own length. Names keep
// their prefix (`gx:Track`) in `name` and lose it in `local` — KML and OGC documents are read by local names.

export interface XmlNode {
  /** the qualified name as written (`kml:Placemark`) */
  name: string;
  /** the name without its prefix (`Placemark`) */
  local: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  /** the element's own text (its text and CDATA pieces joined, not its children's), trimmed by `text()` */
  raw: string;
}

export class XmlError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(`${message} (at ${at})`);
  }
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The text with its entity and character references read (an unknown entity kept as written). */
export function unescapeXml(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENT[e] ?? m;
  });
}

const localOf = (name: string) => {
  const i = name.indexOf(":");
  return i < 0 ? name : name.slice(i + 1);
};

/** The document's root element. Throws XmlError on a malformed document (unclosed or mismatched tags). */
export function parseXml(src: string, o: { maxNodes?: number } = {}): XmlNode {
  const maxNodes = o.maxNodes ?? 5_000_000;
  const n = src.length;
  let i = 0;
  let count = 0;
  const top: XmlNode = { name: "#document", local: "#document", attrs: {}, children: [], raw: "" };
  const stack: XmlNode[] = [top];
  // (a byte-order mark)
  if (src.charCodeAt(0) === 0xfeff) i = 1;
  while (i < n) {
    const lt = src.indexOf("<", i);
    const end = lt < 0 ? n : lt;
    if (end > i) {
      const t = src.slice(i, end);
      // (text outside the root: whitespace, ignored)
      if (stack.length > 1) stack[stack.length - 1]!.raw += unescapeXml(t);
    }
    if (lt < 0) break;
    i = lt;
    const c = src[i + 1];
    if (c === "?") {
      const e = src.indexOf("?>", i + 2);
      if (e < 0) throw new XmlError("unclosed processing instruction", i);
      i = e + 2;
    } else if (c === "!") {
      if (src.startsWith("<!--", i)) {
        const e = src.indexOf("-->", i + 4);
        if (e < 0) throw new XmlError("unclosed comment", i);
        i = e + 3;
      } else if (src.startsWith("<![CDATA[", i)) {
        const e = src.indexOf("]]>", i + 9);
        if (e < 0) throw new XmlError("unclosed CDATA", i);
        if (stack.length > 1) stack[stack.length - 1]!.raw += src.slice(i + 9, e);
        i = e + 3;
      } else {
        // (<!DOCTYPE …>, its internal subset [ … ] skipped whole — never expanded)
        let depth = 0;
        let j = i + 2;
        for (; j < n; j++) {
          const ch = src[j];
          if (ch === "[") depth++;
          else if (ch === "]") depth--;
          else if (ch === ">" && depth <= 0) break;
        }
        if (j >= n) throw new XmlError("unclosed declaration", i);
        i = j + 1;
      }
    } else if (c === "/") {
      const e = src.indexOf(">", i + 2);
      if (e < 0) throw new XmlError("unclosed end tag", i);
      const name = src.slice(i + 2, e).trim();
      const open = stack.pop();
      if (!open || open === top || open.name !== name) throw new XmlError(`mismatched </${name}>`, i);
      i = e + 1;
    } else {
      // a start tag: its name, its attributes, maybe self-closed
      let j = i + 1;
      while (j < n && !/[\s/>]/.test(src[j]!)) j++;
      const name = src.slice(i + 1, j);
      if (!name) throw new XmlError("empty tag name", i);
      const attrs: Record<string, string> = {};
      let self = false;
      for (;;) {
        while (j < n && /\s/.test(src[j]!)) j++;
        if (j >= n) throw new XmlError(`unclosed <${name}>`, i);
        if (src[j] === ">") {
          j++;
          break;
        }
        if (src[j] === "/" && src[j + 1] === ">") {
          self = true;
          j += 2;
          break;
        }
        let k = j;
        while (k < n && !/[\s=/>]/.test(src[k]!)) k++;
        const an = src.slice(j, k);
        if (!an) throw new XmlError(`bad attribute in <${name}>`, j);
        while (k < n && /\s/.test(src[k]!)) k++;
        if (src[k] !== "=") {
          // (an attribute without a value: tolerated, empty)
          attrs[an] = "";
          j = k;
          continue;
        }
        k++;
        while (k < n && /\s/.test(src[k]!)) k++;
        const q = src[k];
        if (q !== '"' && q !== "'") throw new XmlError(`unquoted attribute ${an}`, k);
        const e = src.indexOf(q, k + 1);
        if (e < 0) throw new XmlError(`unclosed attribute ${an}`, k);
        attrs[an] = unescapeXml(src.slice(k + 1, e));
        j = e + 1;
      }
      if (++count > maxNodes) throw new XmlError("too many elements", i);
      const node: XmlNode = { name, local: localOf(name), attrs, children: [], raw: "" };
      stack[stack.length - 1]!.children.push(node);
      if (!self) stack.push(node);
      i = j;
    }
  }
  if (stack.length > 1) throw new XmlError(`unclosed <${stack[stack.length - 1]!.name}>`, n);
  const root = top.children[0];
  if (!root) throw new XmlError("no root element", 0);
  return root;
}

/** The element's trimmed text. */
export const text = (x: XmlNode | undefined | null): string => (x ? x.raw.trim() : "");

/** The first child by local name (case-sensitive, as XML is). */
export function child(x: XmlNode | undefined | null, local: string): XmlNode | undefined {
  if (!x) return undefined;
  for (const c of x.children) if (c.local === local) return c;
  return undefined;
}

/** The children by local name. */
export function kids(x: XmlNode | undefined | null, local: string): XmlNode[] {
  return x ? x.children.filter((c) => c.local === local) : [];
}

/** A path of local names from an element: its first match. */
export function path(x: XmlNode | undefined | null, ...names: string[]): XmlNode | undefined {
  let cur = x ?? undefined;
  for (const nm of names) cur = child(cur, nm);
  return cur;
}

/** Every descendant by local name, in document order. */
export function descendants(x: XmlNode, local: string, out: XmlNode[] = []): XmlNode[] {
  for (const c of x.children) {
    if (c.local === local) out.push(c);
    descendants(c, local, out);
  }
  return out;
}

/** An attribute by local name (any prefix: `xlink:href` read as `href`). */
export function attr(x: XmlNode | undefined | null, local: string): string | undefined {
  if (!x) return undefined;
  if (local in x.attrs) return x.attrs[local];
  for (const k in x.attrs) if (localOf(k) === local) return x.attrs[k];
  return undefined;
}
