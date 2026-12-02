// The flight lab's page-side sampler (window.__lab): every figure of the flight read loosely from __bh — the
// craft, its orbit, the autopilot and its hold, the hub's card, the entry and its guidance (commanded bank,
// predicted miss, the approach's aimed and flown slopes), the air, the attitude, the rollout, the docking,
// the planner's nodes, the propellant — and the assistants' own graphs (optimum, corridor, flown) with the
// craft's point on them. Shared by the flight lab (tests/flight/lib/lab.ts) and every e2e test's recorder
// (tests/e2e/lib/telemetry.ts).

/** What the page reports each sample — `window.__lab.sample()` (the fields absent where they do not apply). */
// biome-ignore lint/suspicious/noExplicitAny: the page's own state, read loosely (a field missing is null)
export type Sample = Record<string, any>;

/** The page side: the sampler, the messages caught — installed once per page. */
export const LAB_PAGE = `(() => {
  if (window.__lab) return true;
  const safe = (f) => { try { const v = f(); return v === undefined ? null : v; } catch { return null; } };
  const r = (x, k = 1) => typeof x === "number" && Number.isFinite(x) ? Math.round(x * k) / k : x;
  const msgs = [];
  const c = __bh.camera;
  const prev = c.onPilotMessage;
  c.onPilotMessage = (t) => { msgs.push({ t: __bh.sim.time * 4.925490947e-6 * __bh.settings.massSolar, text: String(t) }); prev?.(t); };
  // (the assistants' own graphs — the corridor, the optimum, what was flown — the latest of each kind, and
  // where the craft was on it at each sample: the corridor charts of the report)
  const graphs = {}, onGraph = {};
  // (light: the hub's and the runway's caches kept — cheaper, sampled every half second of a test's stepped
  // flight; their caches are keyed on the autopilot and the wheels, so a read never returns a state before's)
  // (TARS's two readers, found once: get_state and get_telemetry — read-only, observers)
  let tools = null;
  const TOOLS = () => {
    if (!tools) {
      const T = safe(() => __bh.tars.tools()) ?? [];
      tools = { state: T.find((t) => t.name === "get_state"), tel: T.find((t) => t.name === "get_telemetry"), sig: new AbortController().signal };
    }
    return tools;
  };
  const sample = (light = false) => {
    const c = __bh.camera, p = c.pilot, s = __bh.settings, st = safe(() => __bh.game.status()) ?? {};
    // (the hub's card and the runway's view anew: their caches last a fraction of a wall second — at fixed
    // steps, many seconds of flight: a sample read the card of the final's turn on its flare)
    if (!light) c.hubCache = c.runwayCache = null;
    const h = safe(() => c.hubInfo()), R = c.entryRun, A = c.airFlight, i = safe(() => c.flightInfo()) ?? {};
    const G = h?.graph;
    if (G && G.kind) {
      graphs[G.kind] = { kind: G.kind, title: G.title, x: G.x, y: G.y, ideal: G.ideal, lo: G.lo, hi: G.hi, flown: G.flown,
        marks: G.marks, levels: G.levels ?? null, state: G.state, about: G.about ?? null };
      if (G.now) (onGraph[G.kind] ??= []).push([__bh.sim.time * 4.925490947e-6 * s.massSolar, G.now[0], G.now[1], G.state]);
    }
    const warp = s.timeSpeed * 4.925490947e-6 * s.massSolar;
    return {
      t: r(__bh.sim.time * 4.925490947e-6 * s.massSolar, 1000), tM: __bh.sim.time, wall: Math.round(performance.now()),
      warp: r(warp, 100), autoWarp: s.autoWarp, rails: safe(() => c.railsNote),
      vessel: s.vessel, mode: s.flightMode, auto: p.auto, hold: p.hold, assist: p.assist, thr: r(p.throttle, 1000),
      label: st.label ?? null, side: st.side ?? null, soi: st.soi ?? null,
      alt: r(st.altKm, 1000), v: r(st.speed, 100), vz: r(st.vVert, 100),
      orbit: st.orbit ? { pe: r(st.orbit.peKm, 10), ap: r(st.orbit.apKm, 10), inc: r(st.orbit.incDeg, 100), ecc: r(st.orbit.ecc, 1e5) } : null,
      target: st.target ? { id: st.target.id, km: r(st.target.distKm, 1000), rate: r(st.target.rate, 1000), ca: r(st.target.caKm, 1000) } : null,
      next: st.next ? st.next.kind + ":" + st.next.body + " " + Math.round(st.next.inS) + "s" : null,
      hub: h ? { title: h.title, phase: h.phase, next: h.next, rows: h.rows, say: h.say, graph: h.graph ? h.graph.kind + ":" + h.graph.state : null } : null,
      entry: R ? { ph: R.phase, site: R.site?.name ?? null, tBurn: r(R.tBurn), dv: r(R.dv, 10), prof: R.prof?.phase ?? null, leg: R.leg ?? null,
        ga: R.gaN ?? 0, dh: R.dhCheck ? { across: r(R.dhCheck.across, 10), dh: r(R.dhCheck.dh, 10), ga: R.dhCheck.ga } : null,
        miss: R.guid?.lastMiss ? { along: r(R.guid.lastMiss.along / 1000, 10), across: r(R.guid.lastMiss.across / 1000, 10) } : null,
        app: R.app ? { along: r(R.app.along), across: r(R.app.across, 10), agl: r(R.app.agl), speed: r(R.app.speed, 10), gRef: r(((R.app.gRef ?? NaN) * 180) / Math.PI, 100), gam: r(((R.app.gam ?? NaN) * 180) / Math.PI, 100), brake: r(c.airBrake, 100), spiral: R.spiral ? { r: r(R.spiral.r), side: R.spiral.side } : null } : null } : null,
      runway: safe(() => { const w = c.runwayView?.(); return w ? { along: r(w.along), across: r(w.across, 10) } : null; }),
      // (an ILS approach — the F-35's procedure, the A320's FMGC —: its runway, the needles [dots], the distance, its phase;
      // the A320's modes, its configuration; the last approach's grade)
      ils: safe(() => { const x = c.ilsInfo(); return x ? { id: x.id, loc: r(x.loc, 100), gs: r(x.gs, 100), dme: r(x.dme, 100), phase: x.phase, auto: x.auto } : null; }),
      fmgc: safe(() => { const F = c.a320Fmgc; return F ? { lat: F.lat, vert: F.vert, latArmed: F.latArmed, vertArmed: (F.vertArmed ?? []).join(" "), ap: F.ap, athr: F.athr, phase: F.phase, hdg: F.hdg, alt: F.alt } : null; }),
      cfg: { flaps: r((c.airFlight?.cfg?.flaps ?? 0) * 4, 10), gear: !!c.gearDown },
      ilsLast: safe(() => c.ilsLast ? { rwy: c.ilsLast.rwy, score: c.ilsLast.score, notes: c.ilsLast.notes, touch: c.ilsLast.touch ? { along: r(c.ilsLast.touch.along), across: r(c.ilsLast.touch.across, 10), vs: r(c.ilsLast.touch.vs, 100) } : null } : null),
      air: A ? { g: r(A.g, 100), gPeak: r(A.gPeak, 100), fail: A.failure ?? null, body: A.body || null,
        mach: r(A.last?.out?.mach, 100), q: r((A.last?.out?.q ?? 0) / 1000, 100), alpha: r(((A.last?.out?.alpha ?? 0) * 180) / Math.PI, 100),
        beta: r(((A.last?.out?.beta ?? 0) * 180) / Math.PI, 100), heat: r((A.last?.out?.heat ?? 0) / 1000, 10), stalled: !!A.last?.out?.stalled,
        ld: A.last?.out?.D > 0 ? r(A.last.out.L / A.last.out.D, 100) : null, h: r(A.last?.h), aspeed: r(A.last?.speed, 10) } : null,
      att: safe(() => { const a = c.attitudeNow(); return a.pitch === undefined ? null : { pitch: r((a.pitch * 180) / Math.PI, 100), bank: r((a.bank * 180) / Math.PI, 100), hdg: r((a.heading * 180) / Math.PI, 10) }; }),
      bankCmd: R && typeof R.bank === "number" ? r((R.bank * 180) / Math.PI, 100) : null,
      // (the bank flown as commanded — the guidance's damped in the entry —, and as measured about the velocity)
      bankFlownCmd: R && typeof (R.phase === "entry" ? (R.bankFlown ?? R.bank) : R.bank) === "number" ? r(((R.phase === "entry" ? (R.bankFlown ?? R.bank) : R.bank) * 180) / Math.PI, 100) : null,
      bankVel: safe(() => { const v = c.attitudeNow().velBank; return typeof v === "number" ? r((v * 180) / Math.PI, 100) : null; }),
      landed: !!c.ourLanded, landedOn: c.ourLanded?.body ?? null, rolling: !!c.rolling,
      rollSite: c.rollSite?.name ?? null, steer: r(((c.noseSteer ?? 0) * 180) / Math.PI, 100),
      dock: c.dockAuto?.phase ?? null,
      dockInfo: c.dockInfo ? { range: r(c.dockInfo.range, 100), lateral: r(c.dockInfo.lateral, 100), closing: r(c.dockInfo.closing, 1000), angle: r(c.dockInfo.angle, 10) } : null,
      docked: !!c.docked, links: safe(() => __bh.fleet?.links?.length ?? null),
      // (the air fleet — PLAN-GUERRE-AAA W1 —: each member flown by the AI beside the pilot's craft, its type, its distance from its
      // place in the formation [m], alive; the craft flown is \`vessel\`: a take-over changes it)
      fleet: safe(() => { const L = c.wing?.list; return L && L.length ? L.map((w) => {
        // (its pose for the replay — fixed to the Earth [m], its nose and top: the craft alive, its wreck falling)
        const F = !w.alive && w.wreck ? w.wreck : null, A = F ? null : w.jet.axes();
        return { k: w.k, type: w.jet.prof.id, name: w.cs ?? null, alive: !!w.alive, dist: r(w.dist, 10), mode: w.mode,
          p: (F ? F.p : w.jet.p).map((x) => r(x, 10)), fwd: (F ? F.fwd : A.fwd).map((x) => r(x, 1000)), up: (F ? F.up : A.up).map((x) => r(x, 1000)),
          v: (F ? F.v : w.jet.v).map((x) => r(x, 10)),
          // (what it shows — its gear moving, flaps, brakes, thrust, surfaces, lights: controller/wingmen.ts memberVis)
          vis: w.vis ? Object.fromEntries(Object.entries(w.vis).map(([k, x]) => [k, r(x, 100)])) : null,
          // (its damage by zones — W4, game/damage.ts —: each zone's share, its engines' fire)
          dmg: w.dmg ? { hp: w.dmg.hp, fire: w.dmg.eng.map((e) => e.fire !== null), out: w.dmg.eng.map((e) => e.out) } : null }; }) : null; }),
      // (the craft flown, for the replay: its place fixed to the Earth [m], its nose and top, its velocity over the ground [m/s])
      own: safe(() => { const o = c.netOwn(); return o ? { p: o.p.map((x) => r(x, 10)), fwd: o.fwd.map((x) => r(x, 1000)), up: o.up.map((x) => r(x, 1000)), v: o.v.map((x) => r(x, 10)),
        // (what it shows, as the room is sent it — ui/netsession.ts vis —: the gear out, flaps, air brake, spoilers, thrust, lights)
        vis: { gear: r(c.gearExt, 100), flaps: r(c.airFlight?.cfg?.flaps ?? 0, 100), brake: r(c.airFlight?.cfg?.brake ?? 0, 100),
          spoilers: c.groundSpoilers ? 1 : 0, throttle: r(p.throttle, 100), ab: c.jetModes?.ab ? 1 : 0, navLights: !!s.navLights },
        // (its damage — W4, controller/damage.ts damageInfo —: zones, engines, effects)
        dmg: c.damageInfo(),
        // (an ejection — W5, controller/eject.ts ejectInfo —: its phase, the pilot's height and descent, the wreck)
        eject: c.ejectInfo() } : null; }),
      // (the fight — Sam, 2 Dec 2026: « tout le combat, les missiles, les flares… visibles en temps réel et historique dans le visualiseur
      // 3D » —: each craft and unit of it (not our own wingmen — the fleet's above —, not a member's stand-in drawn by the fleet), each
      // missile in flight, each decoy burning, a share of the rounds (tracers), fixed to the Earth [m] as the game draws them)
      fight: safe(() => { const C = c.combat; if (!C) return null; const W = C.world, E = (p) => W.earthOf(p).map((x) => r(x, 10)),
        Ed = (v, at) => W.earthDirOf(v, at).map((x) => r(x, 1000)), Ev = (v, at) => W.earthDirOf(v, at).map((x) => r(x, 10)),
        ground = (q) => !q.ai && q.kind !== "ship";
        return {
          targets: W.targets.filter((q) => q.peer === undefined && !q.proxy && !(q.fleetK !== undefined && !q.fleetDrawn) && (q.alive || W.t - q.diedAt < 30)).slice(0, 48)
            .map((q) => ({ id: q.id, name: q.name, kind: q.kind, side: q.friendly ? "friend" : q.neutral ? "neutral" : "hostile", alive: !!q.alive,
              p: E(ground(q) ? [q.p[0], q.p[1], W.groundExact(q.p[0], q.p[1])] : q.p), fwd: Ed(q.fwd, q.p), up: Ed(q.up ?? [0, 0, 1], q.p),
              v: Ev(q.v, q.p) })),
          missiles: W.missiles.filter((m) => m.alive && !m.remote).slice(0, 24).map((m) => ({ id: m.id, kind: m.kind, owner: m.owner,
            p: E(m.p), v: Ev(m.v, m.p), target: m.target })),
          decoys: W.decoys.slice(-40).map((d) => ({ kind: d.kind, p: E(d.p) })),
          rounds: W.rounds.filter((x, k) => k % 3 === 0).slice(-40).map((x) => ({ owner: x.owner, aaa: !!x.aaa, p: E(x.p) })),
          booms: (C.booms ?? []).filter((b) => C.t - b.t < 2).map((b) => ({ p: E(b.p), size: b.size })),
        }; }),
      // (the airport view's traffic — Sam, 2 Dec 2026: « que les e2e aéroport capturent chaque position (brute/interpolée/reconstruite)
      // dans le visualiseur 3D » —: while the view is on, the traffic's audit (src/traffic/audit.ts) at 2 Hz an aircraft, drained here — each
      // aircraft near the airport (45 km, under 6 km over the ground) or in its queue: the last report received (raw: its time, place,
      // height as the feed holds it — over the ellipsoid —, on the ground, barometric, its source), the place the path gives at the moment
      // drawn (interpolated: the smoothing spline, else carried on from the last report), the pose drawn (reconstructed: the runway, the
      // landing made up, the ground's network — its phase, provenance, gear); the director's shot and the one filmed)
      traffic: safe(() => { const A = __bh.airport?.brief?.(); if (!A) { if (window.__labAudit) { __bh.airport?.audit?.(false); window.__labAudit = false; } return null; }
        if (!window.__labAudit) { __bh.airport.audit(true, 2); window.__labAudit = true; }
        const D = __bh.airport.audit(), inQ = new Set(A.queue.map((q) => q.id)), cl = Math.cos(A.lat * Math.PI / 180);
        const near = (la, lo) => Math.hypot((la - A.lat) * 111320, (lo - A.lon) * 111320 * cl) < 45000;
        const ac = [];
        for (const f of D.frames) { const F = f.final, R = f.received, Q = f.fitted; if (!F || !Q) continue;
          if (!(inQ.has(f.id) || f.id === A.current || (near(Q.lat, Q.lon) && (F.over ?? 0) < 6000))) continue;
          ac.push({ id: f.id, td: r(f.drawnTime, 100), cs: F.cs, type: F.type, len: r(F.len, 10),
            raw: R ? { t: r(R.t, 100), lat: r(R.lat, 1e6), lon: r(R.lon, 1e6), h: r(R.alt, 10), g: !!R.gnd, baro: !!R.baro, src: R.src ?? null, gs: r(R.gs, 10) } : null,
            fit: { lat: r(Q.lat, 1e6), lon: r(Q.lon, 1e6), h: r(Q.altEllipsoid, 10), g: !!Q.gnd, key: Q.key, sure: !!Q.sure },
            fin: { p: F.p.map((x) => r(x, 10)), fwd: F.fwd.map((x) => r(x, 1000)), up: F.up.map((x) => r(x, 1000)), v: F.v.map((x) => r(x, 10)),
              ph: F.phase, g: !!F.gnd, pv: F.provenance ?? "observed", over: r(F.over, 10), gear: r(F.gear, 100), rw: F.runway?.key ?? null,
              land: F.landing ? r(F.landing.td, 10) : null } }); }
        return { code: A.code, lat: A.lat, lon: A.lon, mode: A.mode, shot: A.shot, cur: A.current, eye: A.eyeDist, fov: A.fov, q: A.queue, dropped: D.dropped, ac }; }),
      nodes: c.plan?.nodes?.length ?? 0,
      refine: safe(() => { const q = c.lastRefine; if (!q) return null; const n = q.result && q.result.node; return { role: q.role, at: r(q.at, 1), err: (q.result && q.result.error) || null, node: n ? { t: r(n.t, 1), dvMps: r(Math.hypot(...n.dv) * 299792458, 10), aim: n.aim ? { ok: n.aim.ok, passKm: r(n.aim.passKm, 10) } : null } : null }; }), burning: i.plan?.burning ?? null, xfer: c.transfer?.stage ?? null,
      fuel: r(i.engine?.fuel?.fraction, 1000), spent: r(c.spent * 299792458, 10),
      mission: safe(() => __bh.mission?.active ? __bh.mission.phase : null),
      animate: s.animate, frozen: safe(() => __bh.frozen ?? null),
      // (everything TARS reads — the whole situation, every telemetry group: attitude, air, controls,
      // autopilot, hub, entry, approach, descent, burn, dock, sky — the same readers his tools use)
      state: safe(() => TOOLS().state?.run({}, TOOLS().sig) ?? null),
      tel: safe(() => TOOLS().tel?.run({}, TOOLS().sig) ?? null),
      geo: safe(() => { const g = __bh.sys.geodetic(); return g ? { body: g.body, lat: r(g.lat, 1e4), lon: r(g.lon, 1e4), altM: r(g.altM) } : null; }),
      // (the machine: frame rates, the GPU's frame and passes, the render's scale and quality, the CPU's
      // sections, the device's generation, the heap, the sound's buses)
      perf: safe(() => { const q = __bh.game.perf(); return { loopFps: q.loopFps, renderFps: q.renderFps, worstLoopMs: q.worstLoopMs, gpuFrameMs: q.gpuFrameMs,
        gpuPassesMs: q.gpuPassesMs, renderScale: q.renderScale, quality: q.quality, tier: q.tier?.level ?? null, image: q.image,
        cpu: Object.fromEntries((q.cpu ?? []).slice(0, 12).map((x) => [x.section, x.ms])) }; }),
      gpu: safe(() => ({ generation: __bh.gpu.generation(), lost: __bh.gpu.lost() })),
      heapMB: safe(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e5) / 10 : null)),
      audio: safe(() => (typeof __sound !== "undefined" && __sound.busLevels ? __sound.busLevels() : null)),
    };
  };
  // (the flight waiting on the planner's worker — a node's re-aim, the entry's next bank: a player's
  // frames go on at the wall's pace meanwhile, so the fixed steps do too, not hundreds ahead of it)
  const waiting = () => !!(c.plan?.nodes?.some((n) => c.refineState?.get(n)?.pending) || c.entryRun?.pending);
  window.__lab = { msgs, sample, graphs, onGraph, waiting };
  return true;
})()`;
