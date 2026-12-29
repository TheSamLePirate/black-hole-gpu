// Les guides de pilotage : la disposition du clavier, les planches, les listes cochées, la recherche, le sommaire, l'image en grand.
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const garde = {
    lit(k) { try { return localStorage.getItem(k); } catch { return null; } },
    met(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
  };

  // --- une image absente du site (GitHub Pages les laisse au serveur du jeu) : prise là-bas
  const SERVEUR = "https://samlepirate.org/docs/guides/";
  const secours = (im) => {
    const s = im.getAttribute("src");
    if (im.dataset.secours || !s || /^https?:/.test(s) || location.protocol === "file:" || location.hostname === "samlepirate.org") return;
    im.dataset.secours = "1";
    im.src = SERVEUR + s;
  };
  addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement) secours(e.target); }, true);
  for (const im of document.images) if (im.complete && !im.naturalWidth && im.loading !== "lazy") secours(im);

  // --- la disposition du clavier
  const disp = $("#disposition");
  const poser = (d) => { document.documentElement.dataset.disposition = d; for (const e of $$(".kl")) e.textContent = e.dataset[d]; };
  const vue = garde.lit("kerr.guide.clavier") ?? (/Mac/i.test(navigator.platform ?? "") ? "mac" : "pc");
  if (disp) {
    disp.value = vue;
    disp.addEventListener("change", () => { garde.met("kerr.guide.clavier", disp.value); poser(disp.value); });
  }
  poser(vue);

  // --- les planches et la manette : un repère et sa ligne s'allument ensemble
  for (const f of $$(".planche, .manette")) {
    const pins = $$(".pin", f);
    const lignes = $$("li[data-i]", f);
    const allume = (i, venir) => {
      for (const p of pins) p.classList.toggle("on", p.dataset.i === i);
      for (const l of lignes) {
        const oui = l.dataset.i === i;
        l.classList.toggle("on", oui);
        if (oui && venir) l.scrollIntoView({ block: "nearest" });
      }
    };
    for (const p of pins) {
      p.addEventListener("click", () => allume(p.dataset.i, true));
      p.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && allume(p.dataset.i, false));
    }
    for (const l of lignes) {
      l.addEventListener("click", (e) => { if (!e.target.closest("a,button")) allume(l.dataset.i, false); });
      l.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && allume(l.dataset.i, false));
    }
  }

  // --- ce qui défile sur le côté (le clavier, un grand tableau) : le bord s'estompe là où il en reste
  const bords = (d) => {
    const reste = d.scrollWidth - d.clientWidth;
    d.classList.toggle("deborde", reste > 8);
    d.classList.toggle("suite-d", reste - d.scrollLeft > 8);
    d.classList.toggle("suite-g", reste > 8 && d.scrollLeft > 8);
  };
  const suite = new ResizeObserver((l) => { for (const e of l) bords(e.target.closest(".defile")); });
  for (const d of $$(".defile")) {
    d.addEventListener("scroll", () => bords(d), { passive: true });
    suite.observe(d);
    for (const e of d.children) suite.observe(e);
  }

  // --- le clavier : la touche choisie dite sous le dessin
  for (const c of $$(".clavier")) {
    const dit = $(".cl-dit", c);
    dit.textContent = "Choisissez une touche colorée pour lire ce qu'elle fait.";
    for (const k of $$(".kc.on", c))
      k.addEventListener("click", () => {
        for (const x of $$(".choisi", c)) x.classList.remove("choisi");
        for (const x of $$("dl div.on", c)) x.classList.remove("on");
        k.classList.add("choisi");
        dit.replaceChildren(
          ...[...new Set(k.dataset.r.split(" "))].map((i) => {
            const r = $(`dl div[data-i="${i}"]`, c);
            r.classList.add("on");
            const p = document.createElement("p");
            p.append(...[...$("dt", r).childNodes].map((n) => n.cloneNode(true)), " ", ...[...$("dd", r).childNodes].map((n) => n.cloneNode(true)));
            return p;
          }),
        );
      });
  }

  // --- les listes : chaque ligne cochée gardée
  for (const l of $$(".liste")) {
    const cle = `kerr.guide.liste.${l.dataset.cle}`;
    const cases = $$("input", l);
    const faits = new Set((garde.lit(cle) ?? "").split(",").filter(Boolean));
    cases.forEach((x, i) => {
      x.checked = faits.has(String(i));
      x.addEventListener("change", () => garde.met(cle, cases.flatMap((y, j) => (y.checked ? [j] : [])).join(",") || null));
    });
    $(".li-raz", l).addEventListener("click", () => { for (const x of cases) x.checked = false; garde.met(cle, null); });
  }

  // --- un mot expliqué
  let bulle = null;
  const fermeBulle = () => { bulle?.remove(); bulle = null; };
  document.addEventListener("click", (e) => {
    const m = e.target.closest?.(".mot");
    const meme = m && bulle?.dataset.de === m.dataset.def;
    fermeBulle();
    if (!m || meme) return;
    bulle = document.createElement("div");
    bulle.className = "bulle";
    bulle.setAttribute("role", "status");
    bulle.dataset.de = bulle.textContent = m.dataset.def;
    document.body.append(bulle);
    const r = m.getBoundingClientRect();
    bulle.style.left = `${Math.max(16, Math.min(r.left, innerWidth - bulle.offsetWidth - 16)) + scrollX}px`;
    bulle.style.top = `${r.bottom + 8 + scrollY}px`;
  });

  // --- le sommaire : où l'on en est ; le tiroir sur un petit écran
  const som = $("#sommaire");
  if (som) {
    const b = $(".b-sommaire");
    const ouvre = (o) => { som.classList.toggle("ouvert", o); b.setAttribute("aria-expanded", String(o)); document.body.style.overflow = o ? "hidden" : ""; };
    b.addEventListener("click", () => ouvre(!som.classList.contains("ouvert")));
    som.addEventListener("click", (e) => { if (e.target.closest("a")) ouvre(false); });
    const but = new Map($$("a", som).map((a) => [a.hash.slice(1), a]));
    const cibles = [...but.keys()].map((i) => document.getElementById(i)).filter(Boolean);
    const ici = $(".ici");
    let prevu = false;
    const situe = () => {
      prevu = false;
      let vu = null;
      for (const c of cibles) if (c.getBoundingClientRect().top < 140) vu = c;
      for (const x of $$(".ici-ch, .ici-s", som)) x.classList.remove("ici-ch", "ici-s");
      if (!vu) { ici.textContent = ""; return; }
      const a = but.get(vu.id);
      a.classList.add("ici-s");
      const ch = a.closest(".sommaire > ol > li");
      ch.classList.add("ici-ch");
      ici.textContent = $("a", ch).textContent;
      const t = $("a", ch), r = t.getBoundingClientRect(), s = som.getBoundingClientRect();
      if (innerWidth > 1020 && (r.top < s.top || r.bottom > s.bottom - 40)) som.scrollTop += r.top - s.top - 80;
    };
    addEventListener("scroll", () => { if (!prevu) { prevu = true; requestAnimationFrame(situe); } }, { passive: true });
    situe();
  }

  // --- la recherche : les passages du guide qui portent tous les mots
  const q = $("#cherche");
  const res = $("#resultats");
  if (q) {
    const simple = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    let fiches = null;
    const lire = () => {
      let n = 0;
      return $$("main h2, main h3, main h4, main p, main li, main tr, main dl div, main figcaption, main summary").flatMap((e) => {
        if (e.closest(".cl-dit") || (e.matches("li") && $("p, li", e))) return [];
        const t = e.textContent.replace(/\s+/g, " ").trim();
        if (t.length < 3) return [];
        if (!e.id) e.id = `p-${n++}`;
        const ch = e.closest("main > section");
        return [{ id: e.id, t, s: simple(t), ch: $("h2", ch ?? document)?.textContent ?? "", poids: /^H/.test(e.tagName) ? 3 : 1 }];
      });
    };
    const ferme = () => { res.hidden = true; };
    q.addEventListener("input", () => {
      const mots = simple(q.value).split(/\s+/).filter(Boolean);
      if (!mots.length || q.value.trim().length < 2) return ferme();
      fiches ??= lire();
      const trouve = fiches.filter((f) => mots.every((m) => f.s.includes(m))).sort((a, b) => b.poids - a.poids).slice(0, 14);
      res.hidden = false;
      res.replaceChildren(
        ...(trouve.length
          ? trouve.map((f) => {
              const a = document.createElement("a");
              a.href = `#${f.id}`;
              const b = document.createElement("b");
              b.textContent = f.ch;
              const at = Math.max(0, f.s.indexOf(mots[0]) - 60);
              a.append(b, (at ? "… " : "") + f.t.slice(at, at + 170) + (f.t.length > at + 170 ? " …" : ""));
              a.addEventListener("click", () => {
                ferme();
                for (let d = document.getElementById(f.id)?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
              });
              return a;
            })
          : [Object.assign(document.createElement("p"), { textContent: "Rien de tel dans ce guide. Essayez un mot plus court." })]),
      );
    });
    q.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { q.value = ""; ferme(); }
      if (e.key === "Enter") $("a", res)?.click();
      if (e.key === "ArrowDown") { e.preventDefault(); $("a", res)?.focus(); }
    });
    document.addEventListener("click", (e) => { if (!e.target.closest(".resultats, .cherche")) ferme(); });
    addEventListener("keydown", (e) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? ""))) { e.preventDefault(); q.focus(); }
    });
  }

  // --- l'image en grand, ses repères avec elle
  document.addEventListener("click", (e) => {
    const im = e.target.closest?.(".fig img, .pl-image img") ?? e.target.closest?.(".agrandir")?.parentElement.querySelector("img");
    if (!im) return;
    const d = document.createElement("dialog");
    d.className = "loupe";
    d.setAttribute("aria-label", im.alt);
    const v = document.createElement("div");
    v.className = "lp-vue";
    const g = im.cloneNode();
    g.loading = "eager";
    g.removeAttribute("id");
    const dit = document.createElement("div");
    dit.className = "lp-dit";
    const f = im.closest("figure");
    const pins = $$(".pin", f).map((p) => {
      const c = p.cloneNode(true);
      const l = $(`.pl-liste li[data-i="${p.dataset.i}"]`, f);
      c.addEventListener("click", () => {
        for (const x of $$(".pin", v)) x.classList.toggle("on", x === c);
        const b = document.createElement("b");
        b.textContent = `${$("b", l).textContent} : `;
        dit.replaceChildren(b, ...[...$("span", l).childNodes].map((n) => n.cloneNode(true)));
      });
      return c;
    });
    const x = Object.assign(document.createElement("button"), { type: "button", className: "lp-fermer", textContent: "Fermer" });
    x.addEventListener("click", () => d.close());
    g.addEventListener("click", (ev) => {
      const r = g.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width, py = (ev.clientY - r.top) / r.height;
      const grand = d.classList.toggle("grand");
      d.style.setProperty("--lp", grand ? `${Math.max(g.naturalWidth, innerWidth * 1.6)}px` : "100%");
      const n = g.getBoundingClientRect();
      d.scrollTo(px * n.width - innerWidth / 2, py * n.height - innerHeight / 2);
    });
    v.append(g, ...pins);
    d.append(v, x, dit);
    d.addEventListener("close", () => d.remove());
    document.body.append(d);
    d.showModal();
  });

  // --- la fiche de genou imprimée seule
  for (const b of $$(".b-imprimer"))
    b.addEventListener("click", () => {
      document.documentElement.classList.add("fiche-seule");
      print();
      document.documentElement.classList.remove("fiche-seule");
    });
}
