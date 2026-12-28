import { VESSELS } from "../../../src/vessels";
import { cloudEdgeStats } from "../lib/cloud-stability";
import { FORM_Z, FORM_COUNT, FORM_LEVELS } from "../../../src/noise3d";
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { EARTH_SETTINGS } from "../lib/plan-views";
import { CLOUD_FORMS, CLOUD_DETAILS } from "../../../src/settings";

// @class: probe-perf — Mediterranean cloud layers in the real renderer, aircraft at fixed poses.
// Duration: ~6 min on M1 Max.
// Done when: each selected formation has a screenshot, valid cloud timings and no GPU errors.
const compact = process.env.FORM_COMPACT === "1";
const repeat = process.env.FORM_REPEAT === "1";
const diagnose = process.env.FORM_DIAG === "1";
const OUT = process.env.FORM_OUT ?? "remote-results/cloud-forms";
afterAll(stopServer);
test.skipIf(!E2E)(
  "Weather atlas, light and sampling profiles",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    const results: Record<string, unknown> = {};
    try {
      await app.js(
        `(()=>{Object.assign(__bh.settings,${EARTH_SETTINGS},{vessel:"f35",lookProfile:"neutral",f35Invulnerable:true,motionBlur:0,dof:false,autoExposure:true,exposure:0,earthOrtho:false,earthIgnRelief:false,earthRasterScale:${compact ? 0.5 : 1},realtimeSubsampling:1,earthRasterShading:"${compact ? "quarter" : "every"}"});return 1})()`,
      );
      await app.waitFor('__bh.fleet.active==="f35"', 60000);
      const edges = process.env.FORM_EDGES === "1";
      if (edges || process.env.FORM_SHAFTS === "1") {
        await app.scenario("Manual weather · free camera under broken cover");
        await app.js(`(()=>{__bh.freeze(false);Object.assign(__bh.settings,{ship:false,cloudDetail:"balanced",autoExposure:true,exposure:0});
          __bh.refresh();document.body.classList.add("hide-ui");return 1})()`);
        await app.waitFor("!__bh.camera.piloting", 30000);
        for (const [name, form, h, heading, pitch, hour, cover, visibility] of [
          ["rays", "cumulus", 420, 274, 10, "17:15", 66, 15000],
          ["breaks", "stratocumulus", 750, 293, 7, "17:55", 75, 24000],
          ["sunbreak", "cumulus", 850, 255, 8, "16:00", 41, 26000],
          ["anvil", "cumulonimbus", 3800, 290, 5, "17:20", 58, 30000],
        ] as const) {
          if (edges && name !== "anvil") continue;
          const place = `__bh.film.eye(42.8,5.9,${h}+__bh.sys.geoid(42.8,5.9),${heading},${pitch},68)`;
          await app.js(`(()=>{__bh.freeze(false);__bh.game.setDate("2026-07-10T${hour}:00Z");
            for(const [k,v] of Object.entries({weather:"custom",cloudForm:"${form}",wx1Base:${name === "sunbreak" ? 3500 : 1250},wx1Depth:${name === "anvil" ? 7600 : 1850},wx1Cover:${cover},wx2Cover:0,wxVisibility:${visibility},wxRain:0,wxLightning:0}))__bh.game.set(k,v);
            ${place};__bh.freeze(true);return 1})()`);
          await app.settled(300000);
          for (const strength of name === "anvil" ? [100] : [100, 0, 150, 100]) {
            const id = `${name}-${strength}${results[`${name}-${strength}`] ? "-repeat" : ""}`;
            await app.scenario(id);
            const row = await app.js<{ bits: number; errors: number; weight: number; coverage: number }>(`(async()=>{
              __bh.game.set("sunShafts",${strength});${place};const r=__bh.renderer;
              for(let i=0;i<60;i++){__bh.touch();await new Promise(q=>requestAnimationFrame(q))}
              return {bits:(r.paramsU[70]>>>11)&31,errors:r.gpuErrors,weight:r.weatherBlock[0],coverage:r.weatherBlock[6],ev:r.autoEV}
            })()`);
            results[id] = row;
            await app.shot(`${OUT}/${id}.png`);
            if (edges) {
              // Wait for exposure to settle before comparing repeated draws of the same view.
              let lastFrame = -1;
              for (let k = 0; k < 5; k++) {
                const state = await app.js<{ ev: number; errors: number; frame: number }>(`(async()=>{
                  for(let j=0;j<${k === 0 ? 90 : 8};j++){__bh.touch();await new Promise(q=>requestAnimationFrame(q))}
                  const r=__bh.renderer;return {ev:r.autoEV,errors:r.gpuErrors,frame:r.completedFrames}
                })()`);
                expect(state.errors).toBe(0);
                expect(state.frame).toBeGreaterThan(lastFrame);
                lastFrame = state.frame;
                results[`edge-${k}`] = state;
                await app.shot(`${OUT}/edge-${k}.png`);
              }
              results.stability = await cloudEdgeStats(OUT);
            }
            expect(row.bits).toBe(1 + strength / 5);
            expect(row.weight).toBe(1);
            expect(row.coverage).toBeCloseTo(cover / 100, 4);
            expect(row.errors).toBe(0);
          }
        }
        return;
      }
      const live = process.env.FORM_FLIGHT === "live";
      if (live || process.env.FORM_FLIGHT === "1") {
        for (const [weather, altitude] of [
          ["cloudy", 1900],
          ["storm", 4500],
        ] as const) {
          if (live && weather !== "storm") continue;
          for (const profile of ["balanced", "performance"]) {
            const id = `${weather}-${profile}`;
            await app.scenario(`${id} · flight setup`);
            await app.js(`(()=>{__bh.freeze(false);__bh.game.setDate("2026-07-10T17:30:00Z");
              __bh.game.set("weather","${weather}");__bh.game.set("earthClouds",1);
              __bh.game.set("cloudDetail","${profile}");__bh.game.flyAt(42.8,5.9,${altitude},270,140);
              __bh.settings.shipMount="cockpit";__bh.camera.setLook(0,0);
              document.body.classList.add("hide-ui");__bh.freeze(true);return 1})()`);
            await app.settled(300000);
            await app.waitFor("__bh.renderer.tracerSettled && !__bh.renderer.compilesPending", 120000);
            await app.js(`(async()=>{__bh.settings.shipMount="cockpit";__bh.camera.setLook(0,0);
              __bh.camera.pilot.throttle=0.65;for(let i=0;i<32;i++){__bh.touch();await new Promise(q=>requestAnimationFrame(q))}return 1})()`);
            if (live) await app.js("(()=>{__bh.freeze(false);return 1})()");
            for (const phase of ["straight", "pan", "recovery"]) {
              const key = `${id}-${phase}`;
              await app.scenario(key);
              const row = await app.js<{ samples: number[][]; unsafe: number; done: number; errors: number; moved: boolean }>(`(async()=>{
                const r=__bh.renderer,p=r.prof, every=p.every,enabled=p.enabled;
                const f=()=>new Promise(q=>{__bh.touch();requestAnimationFrame(q)});
                const phase="${phase}",pan=phase==="pan",samples=[],motion=[],live=${live};
                const from=__bh.sys.geodetic(),t0=__bh.time();
                let unsafe=0,done=r.completedFrames,start=performance.now();
                p.every=live?3:1;p.enabled=true;
                try{
                  let seen=p.frames;
                  for(let j=0;live?performance.now()-start<10000:j<90;j++){
                    if(!live)__bh.step(1/30);
                    if(pan)__bh.camera.setLook(live?72*Math.min(1,(performance.now()-start)/10000):0.8*(j+1),0);
                    await f();
                    if(r.gpuErrors||__bh.camera.ourLanded||__bh.camera.airFlight.failure)throw Error("Flight or GPU failure");
                    if(r.frameMotionPx>=4&&r.cloudAmortizedNow)unsafe++;
                    if(r.cloudDiagonalNow && (r.cloudAmortizedNow||r.frameMotionPx>=32*r.size.height/800))unsafe++;
                    motion.push([r.frameMotionPx,Number(r.cloudAmortizedNow),Number(r.cloudDiagonalNow)]);
                    if(seen===p.frames)continue;
                    seen=p.frames;
                    if(j<6)continue;
                    const rows=p.table(1),get=label=>rows.find(a=>a.label===label)?.last;
                    const cloud=[get("clouds' shadow map"),get("clouds' light volume"),get("clouds (half)"),get("clouds' history")];
                    if(cloud.every(Number.isFinite))samples.push([...cloud,p.frameMs,j]);
                  }
                  const to=__bh.sys.geodetic();
                  const moved=__bh.time()>t0 && !!from && !!to && (Math.abs(to.lat-from.lat)+Math.abs(to.lon-from.lon)>1e-6);
                  return {samples,motion,unsafe,done:r.completedFrames-done,elapsed:performance.now()-start,errors:r.gpuErrors,size:r.size,from,to,moved};
                }finally{p.every=every;p.enabled=enabled}
              })()`);
              results[key] = row;
              console.log(key, row.samples.length, row.done, "unsafe", row.unsafe);
              await app.shot(`${OUT}/${key}.png`);
              expect(row.samples.length).toBeGreaterThan(5);
              expect(row.done).toBeGreaterThan(5);
              expect(row.unsafe).toBe(0);
              expect(row.errors).toBe(0);
              expect(row.moved).toBe(true);
            }
          }
        }
        return;
      }
      await app.scenario("Eight independent volumes · optical bounds");
      const hashes = await app.js<number[]>(`(async()=>{
        const {device,noiseTexture}=__bh.renderer;
        const stride=128*128*8*${FORM_LEVELS};
        const read=device.createBuffer({size:stride*${FORM_COUNT},usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
        try {
          const enc=device.createCommandEncoder();
          enc.copyTextureToBuffer({texture:noiseTexture,origin:[0,0,${FORM_Z}]},{buffer:read,bytesPerRow:1024,rowsPerImage:128},[128,128,${FORM_LEVELS * FORM_COUNT}]);
          device.queue.submit([enc.finish()]);await read.mapAsync(GPUMapMode.READ);
          const data=new Uint16Array(read.getMappedRange());
          return Array.from({length:${FORM_COUNT}},(_,i)=>{
            let hash=0,nonzero=0;
            for(let j=i*stride/2;j<(i+1)*stride/2;j++){
              if(data[j]>0x3c00)throw Error("optical coefficient outside [0,1] at "+j);
              if(j%4===0){hash=Math.imul(hash^data[j],16777619);if(data[j])nonzero++}
            }
            if(!nonzero||nonzero===stride/8)throw Error("empty or uniform atlas "+i);
            return hash;
          });
        }finally{read.destroy()}
      })()`);
      expect(new Set(hashes).size).toBe(FORM_COUNT);
      results.hashes = hashes;
      for (const [scene, wx, alt, hour, pitch] of [
        ["towers", "storm", 4500, "17:30", 1],
        ["deck", "cloudy", 2900, "13:00", -6],
        ["inside", "cloudy", 1900, "13:00", 1],
        ["dusk", "overcast", 6500, "18:50", -3],
      ] as const) {
        if ((repeat || diagnose) && scene !== "towers") continue;
        const iso = `2026-07-10T${hour}:00Z`;
        const variants: [string, string][] = [["auto", "balanced"]];
        if (repeat) {
          for (let j = 0; j < 3; j++) variants.push(["auto", "performance"], ["auto", "balanced"]);
        } else if (!process.env.FORM_QUICK && !diagnose) {
          if (!compact && scene === "deck") for (const form of CLOUD_FORMS.slice(1)) variants.push([form, "balanced"]);
          if (scene === "towers" || scene === "inside") for (const detail of CLOUD_DETAILS) variants.push(["auto", detail]);
        }
        await app.scenario(scene);
        // A frozen camera can still be on the previous mount. Settle the actual seat,
        // then place again so the easing time never changes the weather sample.
        const seated = `__bh.settings.shipMount==="cockpit" && __bh.renderer.shipPose?.eye.every((v,i)=>Math.abs(v-${JSON.stringify(VESSELS.f35.mounts.cockpit.eye)}[i])<0.03)`;
        await app.js(
          `(()=>{__bh.freeze(false);__bh.game.setDate("${iso}");__bh.game.set("weather","${wx}");__bh.game.set("earthClouds",1);__bh.game.flyAt(42.8,5.9,${alt},270,140);__bh.settings.shipMount="cockpit";document.body.classList.add("hide-ui");__bh.refresh();__bh.camera.viewReset();__bh.settings.shipMount="cockpit";return 1})()`,
        );
        await app.waitFor(seated, 90000);
        await app.js(
          `(()=>{__bh.freeze(true);__bh.game.flyAt(42.8,5.9,${alt},270,140);__bh.settings.shipMount="cockpit";__bh.touch();return 1})()`,
        );
        await app.settled(300000);
        await app.js(`(()=>{__bh.settings.shipMount="cockpit";__bh.camera.setLook(0,${pitch});__bh.game.setDate("${iso}");return 1})()`);
        for (const [index, [form, detail]] of variants.entries()) {
          const key = [scene, form, detail, index].join("-");
          await app.scenario(key);
          await app.js(`(()=>{__bh.game.set("cloudForm","${form}");__bh.game.set("cloudDetail","${detail}");__bh.touch();return 1})()`);
          await app.settled(300000);
          await app.waitFor("__bh.renderer.tracerSettled && !__bh.renderer.compilesPending", 120000);
          const m = await app.js<{ clouds: number; gpuErrors: number; form: string; detail: string }>(`(async()=>{
 const r=__bh.renderer;const f=()=>new Promise(q=>{__bh.touch();requestAnimationFrame(q)});
 for(let j=0;j<45;j++)await f();
 r.prof.enabled=true;r.prof.reset();const start=performance.now();while(performance.now()-start<1800)await f();
 const rows=r.prof.table();const get=(label)=>rows.filter(p=>p.label===label).reduce((s,p)=>s+p.ms,0);
 r.prof.enabled=false;return {clouds:get("clouds (half)"),history:get("clouds' history"),shadow:get("clouds' shadow map"),light:get("clouds' light volume"),autoEV:r.autoEV,gpu:r.prof.frameMs,gpuErrors:r.gpuErrors,form:__bh.settings.cloudForm,detail:__bh.settings.cloudDetail,size:r.size,amortized:r.cloudAmortizedNow,mount:__bh.settings.shipMount}})()`);
          expect(await app.js<boolean>(seated)).toBe(true);
          results[key] = m;
          console.log(key, JSON.stringify(m));
          await app.shot(`${OUT}/${key}.png`);
          expect(m.gpuErrors).toBe(0);
          expect(m.form).toBe(form);
          expect(m.detail).toBe(detail);
          expect(m.clouds).toBeGreaterThan(0);
        }
        if (scene === "inside" && !process.env.FORM_QUICK) {
          await app.scenario("Moving across the layer · 12 s");
          const frames = await app.js<number>(`(async()=>{
            __bh.game.set("cloudDetail","balanced");__bh.camera.pilot.throttle=0.65;
            for(let j=0;j<90;j++){
              for(let k=0;k<4;k++)__bh.step(1/30);
              __bh.touch();await new Promise(q=>requestAnimationFrame(q));
              if(__bh.renderer.gpuErrors||__bh.camera.ourLanded||__bh.camera.airFlight.failure)throw Error("Flight or GPU failure while moving");
            }return 90;
          })()`);
          expect(frames).toBe(90);
          await app.shot(`${OUT}/moving.png`);
          await app.scenario("Performance · rapid turn and recovery");
          await app.js('(()=>{__bh.game.set("cloudDetail","performance");__bh.touch();return 1})()');
          await app.settled(300000);
          for (const [phase, delta] of [
            ["hold", 0],
            ["turn", 2],
            ["rest", 0],
          ] as const) {
            const motion = await app.js<{ fast: number; reused: number; unsafe: number; errors: number }>(`(async()=>{
              const r=__bh.renderer;let fast=0,reused=0,unsafe=0;
              for(let j=1;j<=32;j++){
                __bh.camera.setLook(${phase === "rest" ? 64 : 0}+j*${delta},1);__bh.touch();
                await new Promise(q=>requestAnimationFrame(q));
                if(r.frameMotionPx>=4){fast++;if(r.cloudAmortizedNow||r.cloudDiagonalNow)unsafe++}
                if(r.cloudAmortizedNow)reused++;
              }return {fast,reused,unsafe,errors:r.gpuErrors};
            })()`);
            results[`pan-${phase}`] = motion;
            console.log(`pan-${phase}`, JSON.stringify(motion));
            await app.shot(`${OUT}/pan-${phase}.png`);
            expect(motion.errors).toBe(0);
            expect(motion.unsafe).toBe(0);
            if (phase === "turn") expect(motion.fast).toBeGreaterThan(0);
            else expect(motion.reused).toBeGreaterThan(0);
          }
          await app.js("(()=>{__bh.camera.setLook(0,0);return 1})()");
        }
      }
      if (!process.env.FORM_QUICK && !repeat) {
        await app.scenario("Sun and shadow · free camera");
        await app.js(
          `(()=>{__bh.freeze(false);Object.assign(__bh.settings,{ship:false,cloudDetail:"ultra",autoExposure:true,exposure:0});__bh.refresh();return 1})()`,
        );
        await app.waitFor("!__bh.camera.piloting", 30000);
        for (const [form, weather, height, pitch, heading, hour] of [
          ["cumulus", "cloudy", 2450, -4, 300, "17:40"],
          ["mammatus", "overcast", 350, 15, 260, "16:15"],
          ["sea", "overcast", 1940, -5, 290, "18:45"],
          ["supercell", "storm", 7100, -4, 100, "14:15"],
          ["cirrus", "cloudy", 520, 16, 285, "18:25"],
          ["lenticular", "cloudy", 870, 12, 300, "17:05"],
          ["cumulonimbus", "storm", 9800, -9, 270, "17:10"],
          ["stratocumulus", "overcast", 2400, -8, 95, "07:30"],
          ["auto", "storm", 3600, 3, 280, "21:45"],
        ] as const) {
          if (diagnose && form !== "mammatus" && form !== "supercell") continue;
          await app.scenario(`Free camera · ${form}`);
          const place = `__bh.film.eye(42.8,5.9,${height}+__bh.sys.geoid(42.8,5.9),${heading},${pitch},56)`;
          await app.js(
            `(()=>{__bh.freeze(false);__bh.game.setDate("2026-07-10T${hour}:00Z");__bh.game.set("weather","${weather}");__bh.game.set("cloudForm","${form}");${place};__bh.freeze(true);return 1})()`,
          );
          await app.settled(300000);
          await app.js(
            `(async()=>{${place};for(let k=0;k<64;k++){__bh.touch();await new Promise(q=>requestAnimationFrame(q))}return 1})()`,
          );
          await app.shot(`${OUT}/sky-${form}.png`);
          if (diagnose) {
            for (const [mode, clv, csm] of [
              ["march", false, true],
              ["uncached", false, false],
              ["restore", true, true],
            ] as const) {
              await app.js(`(async()=>{const r=__bh.renderer;r.cloudLightVolumeOn=${clv};r.cloudShadowOn=${csm};
                for(let k=0;k<64;k++){__bh.touch();await new Promise(q=>requestAnimationFrame(q))}return 1})()`);
              await app.shot(`${OUT}/sky-${form}-${mode}.png`);
            }
          }
          expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        }
        if (diagnose) return;
        await app.scenario("Orbit to the planetary layer");
        await app.js(
          `(()=>{__bh.game.setDate("2026-07-10T12:00:00Z");__bh.game.set("weather","fair");__bh.game.set("cloudForm","auto");return 1})()`,
        );
        for (const z of [80000, 35000, 30000, 25000, 5200]) {
          await app.scenario(`Map · ${z} m MSL`);
          await app.js(`(()=>{__bh.film.eye(42.8,5.9,${z}+__bh.sys.geoid(42.8,5.9),270,-25,64);__bh.touch();return 1})()`);
          await app.settled(300000);
          await app.js(`(async()=>{for(let k=0;k<32;k++){__bh.touch();await new Promise(q=>requestAnimationFrame(q))}return 1})()`);
          await app.shot(`${OUT}/map-${z}.png`);
          expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        }
      }
    } finally {
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 2));
      await app.close();
    }
  },
  900000,
);
