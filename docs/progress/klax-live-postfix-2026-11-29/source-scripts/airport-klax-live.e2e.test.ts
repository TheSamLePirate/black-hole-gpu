import { test, expect } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
// KLAX live audit: capture all incoming traffic responses, rendered craft/events, director/radio and screenshots every ten seconds.
// Duration: ~13 min including airport loading, on this Mac in a visible Chrome.
// Done when: 600 seconds of live state and 61 screenshots have been saved with no missing sample hidden.
test.skipIf(!E2E)(
  "KLAX live ten-minute synchronized audit",
  async () => {
    const root = process.env.KLAX_AUDIT_ROOT ?? "docs/progress/klax-live-10min";
    await Bun.write(`${root}/samples.jsonl`, "");
    await Bun.write(`${root}/network.jsonl`, "");
    const app = await App.boot({
      hash: "scene=game:artemis",
      width: 1440,
      height: 900,
      tiles: true,
      initScript: `(()=>{globalThis.__klaxNetwork=[];const f=fetch;globalThis.fetch=async(i,o)=>{const at=Date.now(),url=String(i instanceof Request?i.url:i);let r;try{r=await f(i,o)}catch(e){if(url.includes('/traffic/'))globalThis.__klaxNetwork.push({at,receivedAt:Date.now(),url,error:String(e)});throw e;}if(url.includes('/traffic/')){r.clone().text().then(body=>globalThis.__klaxNetwork.push({at,receivedAt:Date.now(),url,status:r.status,body})).catch(e=>globalThis.__klaxNetwork.push({at,url,error:String(e)}))}return r}})()`,
    });
    try {
      await app.js(
        `(()=>{__bh.airport.audit(true);globalThis.__klaxRadio=[];const say=__bh.voice.say.bind(__bh.voice);__bh.voice.say=line=>{globalThis.__klaxRadio.push({wall:Date.now(),line:{...line}});return say(line)};return true})()`,
      );
      await app.step("KLAX · preparing live airport, 120-second presentation delay");
      await app.js(
        `Object.assign(__bh.settings,{trafficDelay:120,earthTerrain:true,earthOrtho:true,earthSurface:'satellite',earthScenery:'high'})`,
      );
      const warming = Date.now();
      await app.js(`__bh.airport.start('KLAX','tower')`);
      await app.dataSettled("KLAX real satellite and relief", { maxMs: 180000 });
      await app.settled(120000);
      while (Date.now() - warming < 125000) {
        await app.step(`KLAX · building two-minute live history · ${Math.round((Date.now() - warming) / 1000)} s`);
        await Bun.sleep(Math.min(10000, 125000 - (Date.now() - warming)));
      }
      const preflight = await app.js<{
        terrain: boolean;
        ortho: boolean;
        surface: string;
        finest: number;
        orthoFinest: number;
        pending: number;
        orthoPending: number;
        standIns: number;
      }>(
        `(()=>{const t=__bh.renderer.earthTiles;return {terrain:__bh.settings.earthTerrain,ortho:__bh.settings.earthOrtho,surface:__bh.settings.earthSurface,finest:t.finest,orthoFinest:t.orthoFinest,pending:t.pending,orthoPending:t.orthoPending,standIns:t.standIns}})()`,
      );
      await Bun.write(`${root}/preflight.json`, JSON.stringify(preflight, null, 2));
      expect(preflight.terrain).toBe(true);
      expect(preflight.ortho).toBe(true);
      expect(preflight.finest).toBeGreaterThan(0);
      expect(preflight.orthoFinest).toBeGreaterThan(0);
      await app.js(`(__bh.airport.mode('cinema'),__bh.airport.audit(true),globalThis.__klaxRadio=[],true)`);
      await app.js(
        `(()=>{globalThis.__klaxSamples=[];globalThis.__klaxStarted=Date.now();globalThis.__klaxTimer=setInterval(()=>{try{const c=__bh.camera;globalThis.__klaxSamples.push(structuredClone({wall:Date.now(),trafficClock:c.trafficClock?.()??c.trafficT,delay:c.s.trafficDelay,tiles:{finest:__bh.renderer.earthTiles.finest,orthoFinest:__bh.renderer.earthTiles.orthoFinest,pending:__bh.renderer.earthTiles.pending,orthoPending:__bh.renderer.earthTiles.orthoPending,standIns:__bh.renderer.earthTiles.standIns},feed:c.traffic?{planes:[...c.traffic.planes.values()],status:c.traffic.status,error:c.traffic.error,asks:c.traffic.asks}:null,craft:c.trafficNow(),audit:__bh.airport.audit(),airport:__bh.airport.state(),caption:__bh.airport.caption(),voiceEvents:globalThis.__klaxRadio.splice(0),voiceState:{said:__bh.voice.said,queue:__bh.voice.queue},radio:[...document.querySelectorAll('.au-radio-line')].map(e=>e.textContent),camera:{renderFrame:__bh.renderer.lastCam,pose:__bh.viewPose(),geo:c.viewController().geoNow(),settings:c.viewController().s},transition:{hidden:document.querySelector('.airport-transition')?.hidden,text:document.querySelector('.airport-transition')?.textContent}}))}catch(e){globalThis.__klaxSamples.push({wall:Date.now(),error:String(e)})}},1000);return true})()`,
      );
      const out = Bun.file(`${root}/samples.jsonl`).writer(),
        net = Bun.file(`${root}/network.jsonl`).writer();
      const start = Date.now();
      for (let i = 0; i <= 60; i++) {
        const due = start + i * 10000;
        if (Date.now() < due) await Bun.sleep(due - Date.now());
        await app.step(`KLAX · live ${i * 10}/600 s · all traffic, director, radio and camera`);
        const batch = await app.js<{ s: unknown[]; n: unknown[] }>(
          `(()=>{const s=globalThis.__klaxSamples.splice(0),n=globalThis.__klaxNetwork.splice(0);return{s,n}})()`,
        );
        for (const s of batch.s) out.write(`${JSON.stringify(s)}\n`);
        for (const n of batch.n) net.write(`${JSON.stringify(n)}\n`);
        await out.flush();
        await net.flush();
        await app.shot(`${root}/frame-${String(i).padStart(3, "0")}.png`);
        console.log("KLAX_CAPTURE", i, Date.now() - start, batch.s.length, batch.n.length);
      }
      const remaining = await app.js<{ s: unknown[]; n: unknown[] }>(
        `(()=>{clearInterval(globalThis.__klaxTimer);return{s:globalThis.__klaxSamples.splice(0),n:globalThis.__klaxNetwork.splice(0)}})()`,
      );
      for (const s of remaining.s) out.write(`${JSON.stringify(s)}\n`);
      for (const n of remaining.n) net.write(`${JSON.stringify(n)}\n`);
      await out.end();
      await net.end();
      await Bun.write(
        `${root}/run.json`,
        JSON.stringify(
          {
            start: new Date(start).toISOString(),
            end: new Date().toISOString(),
            durationSeconds: (Date.now() - start) / 1000,
            screenshots: 61,
            delay: 120,
            preflight,
            errors: app.cdp.errors,
          },
          null,
          2,
        ),
      );
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
      stopServer();
    }
  },
  1200000,
);
