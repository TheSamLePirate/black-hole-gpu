/* Marketing pages only: silent HDR-first films and a controllable ambient hero. */
(() => {
  const fr = () => document.documentElement.lang === "fr";
  const hdrType = 'video/mp4; codecs="hvc1.2.4.L93.B0"';
  const hero = document.querySelector("[data-hero-video]");
  const heroSection = hero?.closest(".hero");
  const motionButton = document.querySelector("[data-hero-toggle]");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let visible = true;
  let requested = !reduce.matches && !navigator.connection?.saveData;
  let explicitlyStarted = false;
  let userPaused = false;
  let blocked = false;
  let galleryPlaying = false;

  function label() {
    if (!motionButton) return;
    const playing = hero && !hero.paused;
    motionButton.textContent = playing ? "Ⅱ Pause" : (fr() ? "▶ Animer le paysage" : "▶ Play background");
    motionButton.setAttribute("aria-label", playing ? (fr() ? "Mettre le paysage en pause" : "Pause background video") : (fr() ? "Lire le film de fond, sans son" : "Play silent background video"));
    motionButton.setAttribute("aria-pressed", String(playing));
  }

  function loadHero() {
    if (hero.hasAttribute("src")) return;
    hero.muted = true;
    const canHDR = Boolean(hero.canPlayType(hdrType));
    hero.dataset.variant = canHDR ? "hdr" : "sdr";
    hero.src = canHDR ? hero.dataset.hdr : hero.dataset.sdr;
    hero.load();
  }

  function updateHero() {
    if (!hero) return;
    const allowed = requested && visible && !document.hidden && !galleryPlaying && !blocked;
    hero.autoplay = allowed;
    if (!allowed) {
      hero.pause();
      label();
      return;
    }
    loadHero();
    hero.play().catch((error) => {
      // Leaving the viewport during load can abort play(); it is not an autoplay refusal.
      if (error.name === "AbortError") return;
      blocked = true;
      label();
    });
  }

  if (hero && motionButton) {
    motionButton.hidden = false;
    label();
    hero.addEventListener("playing", () => {
      label();
    });
    // Dissolve through the matching still at each loop boundary. Only CSS opacity
    // changes; no canvas, shader, second decoder or per-frame animation loop.
    hero.addEventListener("timeupdate", () => {
      if (hero.paused) return;
      heroSection.classList.toggle("video-ready", hero.currentTime > 0.25 && hero.duration - hero.currentTime > 1);
    });
    hero.addEventListener("pause", label);
    hero.addEventListener("error", () => {
      if (hero.dataset.variant === "hdr") {
        hero.autoplay = false;
        hero.dataset.variant = "sdr";
        hero.src = hero.dataset.sdr;
        hero.load();
        blocked = false;
        updateHero();
      } else {
        blocked = true;
        heroSection.classList.remove("video-ready");
        label();
      }
    });
    motionButton.addEventListener("click", () => {
      requested = hero.paused;
      userPaused = !requested;
      explicitlyStarted = requested;
      blocked = false;
      updateHero();
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateHero();
    }, { threshold: 0.1 }).observe(heroSection);
    document.addEventListener("visibilitychange", updateHero);
    reduce.addEventListener("change", () => {
      requested = !userPaused && !reduce.matches && !navigator.connection?.saveData;
      explicitlyStarted = false;
      blocked = false;
      if (reduce.matches) heroSection.classList.remove("video-ready");
      updateHero();
    });
    navigator.connection?.addEventListener("change", () => {
      if (navigator.connection.saveData && !explicitlyStarted) {
        requested = false;
        updateHero();
      }
    });
    new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }

  const films = [...document.querySelectorAll("video[data-film]")];
  for (const film of films) {
    film.muted = true;
    film.addEventListener("error", () => {
      if (film.dataset.fallback || !film.dataset.sdr) return;
      film.dataset.fallback = "true";
      const resume = !film.paused;
      film.src = film.dataset.sdr;
      film.load();
      if (resume) film.play().catch(() => {});
    });
    film.addEventListener("play", () => {
      for (const other of films) if (other !== film) other.pause();
      galleryPlaying = true;
      updateHero();
    });
    const end = () => { galleryPlaying = films.some((other) => !other.paused); };
    film.addEventListener("pause", end);
    film.addEventListener("ended", end);
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) film.pause();
    }, { threshold: 0.05 }).observe(film);
  }
})();
