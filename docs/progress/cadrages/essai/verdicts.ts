const R="/Users/olivierveinand/Documents/black-hole-gpu-carte-zoom";const {DOMAINS}=await import(`${R}/scripts/mutate.ts`);const {readFileSync}=await import("node:fs");
const read=(f:string)=>readFileSync(`${R}/${f}`,"utf8");const ms=DOMAINS.find((d:any)=>d.id==="aar-law").mutants(read);
const want=JSON.parse(read("docs/progress/verification/mutation-aar-law.json")).survivors.map((s:any)=>s.id);const todo:any[]=[],old:boolean[]=[];
for(const m of ms){const i=want.indexOf(m.id);if(i>=0){want.splice(i,1);todo.unshift(m);old.unshift(true);}else{todo.push(m);old.push(false);}}
const rows=(await Bun.file(import.meta.dir+"/aarpas.jsonl").text()).trim().split("\n").map((l)=>JSON.parse(l));const by=new Map(rows.map((r)=>[r.k,r]));
const f=(k:number)=>({k,ligne:todo[k].line,sorte:todo[k].op,avant:todo[k].before.replace(/\s+/g," ").slice(0,90),passait_avant:old[k]});
const vus=rows.filter((r)=>r.by).map((r)=>({...f(r.k),s:Math.round(r.s)})),non=rows.filter((r)=>!r.by).map((r)=>({...f(r.k),s:Math.round(r.s)}));
const reste=todo.map((_,k)=>k).filter((k)=>!by.has(k)).map(f);
await Bun.write(`${R}/docs/progress/verification/aar-steps-partiel.json`,JSON.stringify({note:"tests/verify/aar-steps-explore.test.ts seul, sur les défauts du domaine aar-law ; un dépassement de temps (900 s) compte comme non vu ; arrêté le 31 déc. 2026 à la demande de Sam",machine:"kerr-mini, basse priorité",total:todo.length,vus,non_vus:non,a_repasser:reste},null,1)+"\n");
console.log("vus",vus.length,"non vus",non.length,"à repasser",reste.length,"dont passaient avant",reste.filter((x)=>x.passait_avant).length);for(const x of non)console.log(JSON.stringify(x));
