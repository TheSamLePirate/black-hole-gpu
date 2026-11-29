import { expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
// KLAX source audit: replay captured real reports without aircraft type replacement; record the model's trajectory versus them.
// Duration: ~1 min on this Mac, depending on Earth compilation.
// Done when: every captured departure/arrival interval has a frame-by-frame trajectory and a screenshot, with no GPU errors.
test.skipIf(!E2E)(
  "KLAX observed traffic audit: source versus rendered trajectory",
  async () => {
    const root = "docs/progress/airport-klax-2026-11-28";
    const input = await Bun.file(root + "/replay-input.json").json();
    const app = await App.boot({
      hash: "scene=game:artemis",
      width: 1440,
      height: 900,
      tiles: true,
      initScript: `(()=>{const f=fetch;globalThis.fetch=(i,o)=>String(i).includes('/traffic/')?Promise.resolve(Response.json({planes:[],ships:[],trace:[]})):f(i,o)})()`,
    });
    try {
      await app.step("KLAX audit · load real airport and replay captured reports");
      await app.js(`__bh.airport.start('KLAX','wing')`);
      await app.js(`(__bh.game.setDate('2026-11-28T20:00:00Z'),__bh.airport.activity(false),true)`);
      await app.settled(120000);
      const results = [];
      for (const C of input.cases) {
        await app.js(`__bh.airport.start('KLAX','wing')`);
        await app.step(`KLAX audit · ${C.label} · ${C.h.length} source reports`);
        const result = await app.js<any>(
          `(()=>{const c=__bh.camera,h=${JSON.stringify(C.h)}.map(p=>({...p,id:p.id+'-${C.label}'})),id=h[0].id;globalThis.__auditT=${C.start};c.trafficClock=()=>globalThis.__auditT+120;c.s.trafficDelay=120;c.traffic={planes:new Map([[id,{p:h.at(-1),prev:h.at(-2),hist:h,heard:h.at(-1).t}]]),ships:new Map()};__bh.airport.activity(false);const rows=[];for(let t=${C.start};t<=${C.end};t+=.1){globalThis.__auditT=t;const p=c.trafficNow().find(p=>p.id===id);if(p)rows.push({t,p:p.p,v:p.v,gnd:p.gnd,over:p.over,msl:p.msl,phase:p.phase,mesh:p.mesh,type:p.type,gear:p.gear,pitch:p.pitch,bank:p.bank,runway:p.runway,provenance:p.provenance})}__bh.refresh();return{rows,network:c.trafficAirport?.net?.source,weather:c.trafficAirport?.weather?.kind}})()`,
        );
        results.push({ label: C.label, ...result });
        await app.waitFor(`__bh.camera.trafficNow().length>0`, 10000);
        const shownId = C.h[0].id + "-" + C.label;
        await app.waitFor(`!!document.querySelector('[data-testid="airport-ui-row-${shownId}"]')`, 10000);
        await app.js(`(document.querySelector('[data-testid="airport-ui-row-${shownId}"]').click(),true)`);
        await app.waitFor(
          `__bh.airport.state().current === '${shownId}' && __bh.airport.state().shot === 'wing' && document.querySelector('.airport-transition').hidden`,
          15000,
        );
        await app.settled(60000);
        await app.shot(root + "/" + C.label + ".png");
        expect(result.rows.length).toBeGreaterThan(20);
      }
      await Bun.write(root + "/replay.json", JSON.stringify(results));
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
      stopServer();
    }
  },
  200000,
);
